import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth, type AuthSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";

export async function getSession(requestHeaders?: Headers): Promise<AuthSession | null> {
  return auth.api.getSession({ headers: requestHeaders ?? (await headers()) });
}

export async function requireSession(): Promise<AuthSession> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function requireApiSession(request: Request): Promise<AuthSession | null> {
  return getSession(request.headers);
}

export async function requireAdmin(): Promise<AuthSession> {
  const session = await requireSession();
  if (!isAdminRole(session.user.role)) redirect("/");
  return session;
}

export type ApiAdminAccess =
  | { ok: true; session: AuthSession }
  | { ok: false; response: Response };

export async function requireApiAdmin(request: Request): Promise<ApiAdminAccess> {
  const session = await requireApiSession(request);
  if (!session) return { ok: false, response: unauthorizedResponse() };
  if (!isAdminRole(session.user.role)) return { ok: false, response: forbiddenResponse() };
  return { ok: true, session };
}

export function unauthorizedResponse() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

export function forbiddenResponse() {
  return Response.json({ error: "Forbidden" }, { status: 403 });
}
