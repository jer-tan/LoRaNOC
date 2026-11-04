import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { deviceInventory, ttnUplinks } from "@/db/schema";
import { OperationsError } from "@/lib/operations-error";
import type { DeviceIdentity } from "@/lib/operations-types";

export function identityFilter(identity: DeviceIdentity) {
  return and(eq(ttnUplinks.deviceId, identity.deviceId), identity.applicationId
    ? eq(ttnUplinks.applicationId, identity.applicationId) : isNull(ttnUplinks.applicationId));
}

export async function resolveDeviceIdentity(deviceId: string, applicationId?: string): Promise<DeviceIdentity> {
  if (applicationId !== undefined) return { deviceId, applicationId: applicationId || null };
  const identities = await db.selectDistinct({ applicationId: ttnUplinks.applicationId })
    .from(ttnUplinks).where(eq(ttnUplinks.deviceId, deviceId)).limit(2);
  if (identities.length > 1) throw new OperationsError(409, "ambiguous-device", "Multiple applications use this device ID. Select an application from Devices or supply applicationId.");
  return { deviceId, applicationId: identities[0]?.applicationId ?? null };
}

export async function getActivityPolicy(identity: DeviceIdentity) {
  const [inventory] = await db.select({
    expectedIntervalSeconds: deviceInventory.expectedIntervalSeconds,
    allowedMissedIntervals: deviceInventory.allowedMissedIntervals, maintenance: deviceInventory.maintenance,
  }).from(deviceInventory).where(and(eq(deviceInventory.deviceId, identity.deviceId), eq(deviceInventory.applicationId, identity.applicationId ?? ""))).limit(1);
  return {
    onlineWindowSeconds: inventory ? inventory.expectedIntervalSeconds * inventory.allowedMissedIntervals : 300,
    maintenance: inventory?.maintenance ?? false,
  };
}
