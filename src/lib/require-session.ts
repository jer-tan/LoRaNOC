import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth, type AuthSession } from "@/lib/auth";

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

export function unauthorizedResponse() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}
