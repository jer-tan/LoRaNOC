import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { DEVICE_READ_PERMISSION } from "@/lib/api-key-options";
import { auth } from "@/lib/auth";
import { requireApiSession } from "@/lib/require-session";

// Keys are accepted only by routes that explicitly use this check. They do
// not act as Better Auth sessions and cannot access administration endpoints.
export async function requireDeviceRead(request: Request): Promise<boolean> {
  const authorization = request.headers.get("authorization");
  if (authorization === null) return Boolean(await requireApiSession(request));

  const match = /^Bearer ([^\s]{1,256})$/i.exec(authorization);
  if (!match) return false;
  const result = await auth.api.verifyApiKey({
    body: { key: match[1], permissions: DEVICE_READ_PERMISSION },
  });
  if (!result.valid || !result.key) return false;

  // The plugin supports keys owned by users or organizations, so its schema
  // does not have a user foreign key. Recheck the owner on every request.
  const [owner] = await db.select({ banned: user.banned, banExpires: user.banExpires })
    .from(user).where(eq(user.id, result.key.referenceId)).limit(1);
  if (!owner) return false;
  return !owner.banned || Boolean(owner.banExpires && owner.banExpires.getTime() < Date.now());
}
