import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, lt, or } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { deviceShareLinks, ttnUplinks } from "@/db/schema";
import { identityFilter } from "@/lib/device-identity";
import { OperationsError } from "@/lib/operations-error";
import type { DeviceIdentity } from "@/lib/operations-types";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function ownedLink(ownerId: string, identity: DeviceIdentity) {
  return and(
    eq(deviceShareLinks.ownerId, ownerId),
    eq(deviceShareLinks.applicationId, identity.applicationId ?? ""),
    eq(deviceShareLinks.deviceId, identity.deviceId),
  );
}

export async function hasDeviceShareLink(ownerId: string, identity: DeviceIdentity) {
  const [link] = await db.select({ deviceId: deviceShareLinks.deviceId }).from(deviceShareLinks)
    .where(ownedLink(ownerId, identity)).limit(1);
  return Boolean(link);
}

export async function createDeviceShareLink(ownerId: string, identity: DeviceIdentity) {
  const [uplink] = await db.select({ id: ttnUplinks.id }).from(ttnUplinks)
    .where(identityFilter(identity)).limit(1);
  if (!uplink) throw new OperationsError(404, "device-not-found", "No uplinks are stored for this device and application.");

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  await db.insert(deviceShareLinks).values({
    tokenHash, ownerId, applicationId: identity.applicationId ?? "", deviceId: identity.deviceId,
  }).onConflictDoUpdate({
    target: [deviceShareLinks.ownerId, deviceShareLinks.applicationId, deviceShareLinks.deviceId],
    set: { tokenHash },
  });
  return token;
}

export async function revokeDeviceShareLink(ownerId: string, identity: DeviceIdentity) {
  await db.delete(deviceShareLinks).where(ownedLink(ownerId, identity));
}

export async function resolveDeviceShareLink(token: string): Promise<DeviceIdentity | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;

  const [link] = await db.select({ deviceId: deviceShareLinks.deviceId, applicationId: deviceShareLinks.applicationId })
    .from(deviceShareLinks)
    .innerJoin(user, eq(deviceShareLinks.ownerId, user.id))
    .where(and(
      eq(deviceShareLinks.tokenHash, hashToken(token)),
      or(eq(user.banned, false), isNull(user.banned), lt(user.banExpires, new Date())),
    ))
    .limit(1);
  return link ? { deviceId: link.deviceId, applicationId: link.applicationId || null } : null;
}
