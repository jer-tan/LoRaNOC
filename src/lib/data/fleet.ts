import "server-only";

import { and, desc, eq, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { deviceInventory, ttnUplinks } from "@/db/schema";
import { deriveAlerts, deriveFleetDevice, deviceKey, FLEET_SNAPSHOT_LIMIT } from "@/lib/fleet";
import { OperationsError } from "@/lib/operations-error";
import type { AlertQuery, FleetQuery, InventoryInput } from "@/lib/operations-validation";
import type { AlertResponse, FleetDevice, FleetDeviceInput, FleetResponse, InventoryConfiguration } from "@/lib/operations-types";
import { resolveDecodedPayload } from "@/lib/ttn/decoder";

export function serializeInventory(row: typeof deviceInventory.$inferSelect): InventoryConfiguration {
  return {
    id: row.id, displayName: row.displayName, site: row.site, owner: row.owner, notes: row.notes,
    expectedIntervalSeconds: row.expectedIntervalSeconds, allowedMissedIntervals: row.allowedMissedIntervals,
    maintenance: row.maintenance, registeredAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}

export async function loadFleetSnapshot(asOf = new Date()): Promise<FleetDevice[]> {
  const [inventory, observed] = await Promise.all([
    db.select().from(deviceInventory).limit(FLEET_SNAPSHOT_LIMIT + 1),
    db.selectDistinctOn([ttnUplinks.applicationId, ttnUplinks.deviceId], {
      applicationId: ttnUplinks.applicationId, deviceId: ttnUplinks.deviceId,
      id: ttnUplinks.id, serverReceivedAt: ttnUplinks.serverReceivedAt, receivedAt: ttnUplinks.receivedAt,
      totalUplinks: sql<number>`count(*) over (partition by ${ttnUplinks.applicationId}, ${ttnUplinks.deviceId})`,
      decodedPayload: ttnUplinks.decodedPayload, frmPayload: ttnUplinks.frmPayload, fPort: ttnUplinks.fPort,
      rssi: ttnUplinks.rssi, snr: ttnUplinks.snr, gatewayId: ttnUplinks.gatewayId,
    }).from(ttnUplinks).where(lte(ttnUplinks.serverReceivedAt, asOf))
      .orderBy(ttnUplinks.applicationId, ttnUplinks.deviceId, desc(ttnUplinks.serverReceivedAt), desc(ttnUplinks.id)).limit(FLEET_SNAPSHOT_LIMIT + 1),
  ]);
  if (inventory.length > FLEET_SNAPSHOT_LIMIT || observed.length > FLEET_SNAPSHOT_LIMIT) {
    throw new OperationsError(422, "fleet-too-large", "The fleet exceeds the supported limit of 1,000 devices. This view cannot show a complete snapshot at that fleet size.");
  }
  const inputs = new Map<string, FleetDeviceInput>();
  for (const row of observed) {
    const input: FleetDeviceInput = {
      applicationId: row.applicationId || null, deviceId: row.deviceId, inventory: null,
      lastReceivedAt: row.serverReceivedAt.toISOString(), lastSeen: (row.receivedAt ?? row.serverReceivedAt).toISOString(),
      totalUplinks: Number(row.totalUplinks), latestUplinkId: row.id.toString(),
      latestDecodedPayload: resolveDecodedPayload(row), lastRssi: row.rssi, lastSnr: row.snr, gatewayId: row.gatewayId,
    };
    inputs.set(deviceKey(input), input);
  }
  for (const row of inventory) {
    const key = deviceKey(row);
    const input = inputs.get(key) ?? {
      applicationId: row.applicationId || null, deviceId: row.deviceId, inventory: null,
      lastReceivedAt: null, lastSeen: null, totalUplinks: 0, latestUplinkId: null,
      latestDecodedPayload: null, lastRssi: null, lastSnr: null, gatewayId: null,
    };
    inputs.set(key, { ...input, inventory: serializeInventory(row) });
  }
  if (inputs.size > FLEET_SNAPSHOT_LIMIT) throw new OperationsError(422, "fleet-too-large", "The combined fleet exceeds the 1,000-device snapshot limit. No partial status or alert results are shown.");
  const order = { overdue: 0, never_seen: 1, reporting: 2, maintenance: 3 };
  return [...inputs.values()].map((input) => deriveFleetDevice(input, asOf))
    .sort((a, b) => order[a.state] - order[b.state] || (a.inventory?.displayName || a.deviceId).localeCompare(b.inventory?.displayName || b.deviceId) || a.key.localeCompare(b.key));
}

function matchesSearch(device: FleetDevice, search: string) {
  return !search || [device.deviceId, device.applicationId, device.inventory?.displayName, device.inventory?.owner]
    .some((value) => value?.toLowerCase().includes(search.toLowerCase()));
}

export async function listFleet(query: FleetQuery, asOf = new Date()): Promise<FleetResponse> {
  const devices = await loadFleetSnapshot(asOf);
  const scoped = devices.filter((device) => matchesSearch(device, query.search) && (!query.site || device.inventory?.site === query.site));
  const counts = { reporting: 0, overdue: 0, never_seen: 0, maintenance: 0 };
  scoped.forEach((device) => counts[device.state]++);
  const filtered = scoped.filter((device) => !query.status || device.state === query.status);
  return {
    items: filtered.slice((query.page - 1) * query.pageSize, query.page * query.pageSize), total: filtered.length,
    page: query.page, pageSize: query.pageSize, asOf: asOf.toISOString(), counts,
    sites: [...new Set(devices.map((device) => device.inventory?.site).filter((site): site is string => Boolean(site)))].sort(),
  };
}

export async function listAlerts(query: AlertQuery, asOf = new Date()): Promise<AlertResponse> {
  const devices = await loadFleetSnapshot(asOf);
  const scoped = devices.filter((device) => matchesSearch(device, query.search) && (!query.site || device.inventory?.site === query.site));
  const alerts = deriveAlerts(scoped);
  const filtered = alerts.filter((alert) => !query.type || alert.type === query.type);
  return {
    items: filtered.slice((query.page - 1) * query.pageSize, query.page * query.pageSize), total: filtered.length,
    page: query.page, pageSize: query.pageSize, asOf: asOf.toISOString(),
    counts: { overdue: alerts.filter((alert) => alert.type === "overdue").length, sensor: alerts.filter((alert) => alert.type === "sensor").length },
    sites: [...new Set(devices.map((device) => device.inventory?.site).filter((site): site is string => Boolean(site)))].sort(),
  };
}

export async function saveInventory(input: InventoryInput, id?: string) {
  if (id) {
    const [row] = await db.update(deviceInventory).set({ ...input, updatedAt: new Date() })
      .where(and(eq(deviceInventory.id, id), eq(deviceInventory.applicationId, input.applicationId), eq(deviceInventory.deviceId, input.deviceId))).returning();
    if (!row) throw new OperationsError(404, "inventory-not-found", "The registered device was not found. Device identity cannot be changed.");
    return serializeInventory(row);
  }
  const [row] = await db.insert(deviceInventory).values(input)
    .onConflictDoNothing({ target: [deviceInventory.applicationId, deviceInventory.deviceId] }).returning();
  if (!row) throw new OperationsError(409, "device-already-registered", "This device is already registered. Edit its existing configuration.");
  return serializeInventory(row);
}
