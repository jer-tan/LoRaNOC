import "server-only";

import { count, eq } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import type { PlatformRole } from "@/lib/roles";
import { isAdminRole } from "@/lib/roles";

export type AccountMutationCheck = { allowed: true } | { allowed: false; reason: string };

async function getUserRole(userId: string): Promise<string | null | undefined> {
  const [record] = await db
    .select({ role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  return record?.role;
}

async function getAdminCount(): Promise<number> {
  const [result] = await db.select({ value: count() }).from(user).where(eq(user.role, "admin"));
  return Number(result?.value ?? 0);
}

export async function checkRoleChange(
  actorId: string,
  targetId: string,
  nextRole: PlatformRole,
): Promise<AccountMutationCheck> {
  if (actorId === targetId && nextRole !== "admin") {
    return { allowed: false, reason: "You cannot remove your own administrator access." };
  }

  const currentRole = await getUserRole(targetId);
  if (currentRole === undefined) return { allowed: false, reason: "User not found." };

  if (isAdminRole(currentRole) && nextRole !== "admin" && (await getAdminCount()) <= 1) {
    return { allowed: false, reason: "At least one administrator must remain." };
  }

  return { allowed: true };
}

export async function checkUserRemoval(actorId: string, targetId: string): Promise<AccountMutationCheck> {
  if (actorId === targetId) {
    return { allowed: false, reason: "You cannot delete your own account." };
  }

  const currentRole = await getUserRole(targetId);
  if (currentRole === undefined) return { allowed: false, reason: "User not found." };

  if (isAdminRole(currentRole) && (await getAdminCount()) <= 1) {
    return { allowed: false, reason: "The last administrator cannot be deleted." };
  }

  return { allowed: true };
}
