import "server-only";

import { and, asc, eq, gte, lt, lte, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { deviceInventory, ttnUplinks } from "@/db/schema";
import { deviceKey } from "@/lib/fleet";
import {
  analyzeResearch,
  RESEARCH_DEVICE_CHOICE_LIMIT,
  RESEARCH_SOURCE_LIMIT,
  ResearchError,
  validateResearchSelection,
  type ResearchDeviceChoice,
  type ResearchResponse,
  type ResearchSelection,
} from "@/lib/research";
import { resolveDecodedPayload } from "@/lib/ttn/decoder";

const effectiveReceivedAt = sql<Date>`coalesce(${ttnUplinks.receivedAt}, ${ttnUplinks.serverReceivedAt})`;
const normalizedApplicationId = sql<string>`coalesce(${ttnUplinks.applicationId}, '')`;

export async function listResearchDevices(asOf = new Date()): Promise<ResearchDeviceChoice[]> {
  const [inventory, observed] = await Promise.all([
    db.select({
      applicationId: deviceInventory.applicationId, deviceId: deviceInventory.deviceId,
      displayName: deviceInventory.displayName, site: deviceInventory.site,
    }).from(deviceInventory).orderBy(asc(deviceInventory.applicationId), asc(deviceInventory.deviceId)).limit(RESEARCH_DEVICE_CHOICE_LIMIT + 1),
    db.selectDistinct({ applicationId: normalizedApplicationId, deviceId: ttnUplinks.deviceId })
      .from(ttnUplinks).where(lte(ttnUplinks.serverReceivedAt, asOf))
      .orderBy(asc(normalizedApplicationId), asc(ttnUplinks.deviceId)).limit(RESEARCH_DEVICE_CHOICE_LIMIT + 1),
  ]);
  const overflow = () => new ResearchError(422, "research-device-choice-limit", "The device list exceeds the supported limit of 1,000 identities. Research choices are unavailable at that fleet size.");
  if (inventory.length > RESEARCH_DEVICE_CHOICE_LIMIT || observed.length > RESEARCH_DEVICE_CHOICE_LIMIT) throw overflow();
  const choices = new Map<string, ResearchDeviceChoice>();
  for (const row of observed) {
    const identity = { applicationId: row.applicationId || null, deviceId: row.deviceId };
    const key = deviceKey(identity);
    choices.set(key, { ...identity, key, inventory: null });
  }
  for (const row of inventory) {
    const identity = { applicationId: row.applicationId || null, deviceId: row.deviceId };
    const key = deviceKey(identity);
    choices.set(key, { ...identity, key, inventory: { displayName: row.displayName, site: row.site } });
  }
  if (choices.size > RESEARCH_DEVICE_CHOICE_LIMIT) throw overflow();
  return [...choices.values()].sort((a, b) => a.deviceId.localeCompare(b.deviceId) || a.key.localeCompare(b.key));
}

export async function getResearch(input: ResearchSelection, asOf = new Date()): Promise<ResearchResponse> {
  const selection = validateResearchSelection(input);
  const filters = and(
    or(...selection.devices.map((device) => and(
      eq(ttnUplinks.deviceId, device.deviceId),
      eq(sql`coalesce(${ttnUplinks.applicationId}, '')`, device.applicationId || ""),
    ))),
    gte(effectiveReceivedAt, new Date(selection.since)),
    lt(effectiveReceivedAt, new Date(selection.until)),
  );
  const rows = await db.select({
    id: ttnUplinks.id,
    applicationId: ttnUplinks.applicationId,
    deviceId: ttnUplinks.deviceId,
    receivedAt: effectiveReceivedAt,
    serverReceivedAt: ttnUplinks.serverReceivedAt,
    fPort: ttnUplinks.fPort,
    frmPayload: ttnUplinks.frmPayload,
    decodedPayload: ttnUplinks.decodedPayload,
  }).from(ttnUplinks).where(filters).orderBy(asc(effectiveReceivedAt), asc(ttnUplinks.id)).limit(RESEARCH_SOURCE_LIMIT + 1);
  if (rows.length > RESEARCH_SOURCE_LIMIT) throw new ResearchError(422, "research-source-limit", "This selection exceeds 10,000 uplinks. Choose fewer devices or a shorter range.");

  const inventory = await db.select({
    applicationId: deviceInventory.applicationId, deviceId: deviceInventory.deviceId,
    displayName: deviceInventory.displayName, site: deviceInventory.site,
    expectedIntervalSeconds: deviceInventory.expectedIntervalSeconds, registeredAt: deviceInventory.createdAt,
  }).from(deviceInventory).where(or(...selection.devices.map((device) => and(
    eq(deviceInventory.deviceId, device.deviceId),
    eq(deviceInventory.applicationId, device.applicationId || ""),
  )))).limit(selection.devices.length);
  return analyzeResearch(selection, rows.map((row) => ({
    id: row.id.toString(), applicationId: row.applicationId, deviceId: row.deviceId,
    receivedAt: new Date(row.receivedAt).toISOString(), serverReceivedAt: new Date(row.serverReceivedAt).toISOString(),
    decodedPayload: resolveDecodedPayload(row),
  })), inventory.map((device) => ({
    applicationId: device.applicationId, deviceId: device.deviceId,
    displayName: device.displayName, site: device.site,
    expectedIntervalSeconds: device.expectedIntervalSeconds,
    registeredAt: device.registeredAt.toISOString(),
  })), asOf);
}
