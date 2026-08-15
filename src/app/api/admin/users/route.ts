import { auth } from "@/lib/auth";
import { checkRoleChange, checkUserRemoval } from "@/lib/admin/users";
import { requireApiAdmin } from "@/lib/require-session";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const listQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
  field: z.enum(["email", "name"]).default("email"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128),
  role: z.enum(["user", "admin"]).default("user"),
});

const setRoleSchema = z.object({
  userId: z.string().trim().min(1).max(255),
  role: z.enum(["user", "admin"]),
});

const removeUserSchema = z.object({ userId: z.string().trim().min(1).max(255) });

const PAGE_SIZE = 25;

function noStoreJson(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "private, no-store, max-age=0");
  return Response.json(body, { ...init, headers });
}

function invalidRequest(error = "Invalid request."): Response {
  return noStoreJson({ error }, { status: 400 });
}

function validMutationOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function parseJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function operationFailed(operation: string, error: unknown): Response {
  const statusCode = typeof error === "object" && error && "statusCode" in error && typeof error.statusCode === "number"
    ? error.statusCode
    : 500;
  const code = typeof error === "object" && error && "status" in error ? String(error.status) : String(statusCode);
  const responseStatus = statusCode >= 400 && statusCode < 500 ? statusCode : 500;
  console.error(`[ADMIN] ${operation} failed (${code})`);
  return noStoreJson({ error: `Unable to ${operation}.` }, { status: responseStatus });
}

export async function GET(request: Request) {
  const access = await requireApiAdmin(request);
  if (!access.ok) return access.response;

  const parsed = listQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return invalidRequest("Invalid account search parameters.");

  const { q, field, page } = parsed.data;

  try {
    const result = await auth.api.listUsers({
      headers: request.headers,
      query: {
        ...(q ? { searchValue: q, searchField: field, searchOperator: "contains" as const } : {}),
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        sortBy: "createdAt",
        sortDirection: "desc",
      },
    });

    return noStoreJson({
      users: result.users.map((account) => ({
        id: account.id,
        name: account.name,
        email: account.email,
        emailVerified: account.emailVerified,
        role: account.role === "admin" ? "admin" : "user",
        createdAt: account.createdAt,
      })),
      total: result.total,
      page,
      pageSize: PAGE_SIZE,
    });
  } catch (error) {
    return operationFailed("load users", error);
  }
}

export async function POST(request: Request) {
  const access = await requireApiAdmin(request);
  if (!access.ok) return access.response;
  if (!validMutationOrigin(request)) return noStoreJson({ error: "Forbidden" }, { status: 403 });

  const parsed = createUserSchema.safeParse(await parseJson(request));
  if (!parsed.success) return invalidRequest("Enter a valid name, email, password, and role.");

  try {
    const result = await auth.api.createUser({ headers: request.headers, body: parsed.data });
    console.info(`[ADMIN] User created by ${access.session.user.id}: ${result.user.id}`);
    return noStoreJson({ success: true, userId: result.user.id }, { status: 201 });
  } catch (error) {
    return operationFailed("create user", error);
  }
}

export async function PATCH(request: Request) {
  const access = await requireApiAdmin(request);
  if (!access.ok) return access.response;
  if (!validMutationOrigin(request)) return noStoreJson({ error: "Forbidden" }, { status: 403 });

  const parsed = setRoleSchema.safeParse(await parseJson(request));
  if (!parsed.success) return invalidRequest("Select a valid user and role.");

  const check = await checkRoleChange(access.session.user.id, parsed.data.userId, parsed.data.role);
  if (!check.allowed) return invalidRequest(check.reason);

  try {
    await auth.api.setRole({ headers: request.headers, body: parsed.data });
    console.info(`[ADMIN] Role changed by ${access.session.user.id}: ${parsed.data.userId} -> ${parsed.data.role}`);
    return noStoreJson({ success: true });
  } catch (error) {
    return operationFailed("change user role", error);
  }
}

export async function DELETE(request: Request) {
  const access = await requireApiAdmin(request);
  if (!access.ok) return access.response;
  if (!validMutationOrigin(request)) return noStoreJson({ error: "Forbidden" }, { status: 403 });

  const parsed = removeUserSchema.safeParse(await parseJson(request));
  if (!parsed.success) return invalidRequest("Select a valid user.");

  const check = await checkUserRemoval(access.session.user.id, parsed.data.userId);
  if (!check.allowed) return invalidRequest(check.reason);

  try {
    await auth.api.removeUser({ headers: request.headers, body: parsed.data });
    console.info(`[ADMIN] User deleted by ${access.session.user.id}: ${parsed.data.userId}`);
    return noStoreJson({ success: true });
  } catch (error) {
    return operationFailed("delete user", error);
  }
}
