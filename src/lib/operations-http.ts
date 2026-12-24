import "server-only";

import { ZodError } from "zod";
import type { AuthSession } from "@/lib/auth";
import { requireApiSession } from "@/lib/require-session";
import { isAdminRole } from "@/lib/roles";
import { OperationsError } from "@/lib/operations-error";
export { OperationsError } from "@/lib/operations-error";

export function noStoreJson(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "private, no-store, max-age=0");
  return Response.json(body, { ...init, headers });
}

export function operationProblem(request: Request, status: number, code: string, detail: string) {
  return noStoreJson({ type: `/api/problems/${code}`, title: detail, status, detail, instance: new URL(request.url).pathname }, {
    status, headers: { "Content-Type": "application/problem+json" },
  });
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  let sameOrigin = false;
  try { sameOrigin = Boolean(origin && new URL(origin).origin === new URL(request.url).origin); } catch { /* Invalid origins have no browser authority. */ }
  if (!sameOrigin) throw new OperationsError(403, "same-origin-required", "Use a same-origin browser request.");
}

export async function operationsRoute(request: Request, work: (session: AuthSession) => Promise<Response>, admin = false) {
  try {
    const session = await requireApiSession(request);
    if (!session) return operationProblem(request, 401, "authentication-required", "Sign in to continue.");
    if (admin) {
      if (!isAdminRole(session.user.role)) return operationProblem(request, 403, "administrator-required", "Administrator access is required.");
      requireSameOrigin(request);
    }
    return await work(session);
  } catch (error) {
    if (error instanceof ZodError) return operationProblem(request, 400, "invalid-parameters", "Check the supplied fields and filters.");
    if (error instanceof OperationsError) return operationProblem(request, error.status, error.code, error.message);
    console.error("[OPERATIONS] request failed", { path: new URL(request.url).pathname });
    return operationProblem(request, 500, "operation-failed", "Unable to load or save this data. Try again.");
  }
}

export async function boundedJson(request: Request) {
  if (!request.body) throw new OperationsError(400, "invalid-json", "Provide a JSON request body.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16384) {
      await reader.cancel();
      throw new OperationsError(413, "request-too-large", "The inventory form is too large.");
    }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown; }
  catch { throw new OperationsError(400, "invalid-json", "Provide a valid JSON request body."); }
}
