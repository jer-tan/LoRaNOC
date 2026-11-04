import "server-only";

import { and, desc, gte, lt, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { ttnUplinks } from "@/db/schema";
import { isDeviceOnline } from "@/lib/device-status";
import { getActivityPolicy, identityFilter, resolveDeviceIdentity } from "@/lib/device-identity";
import { resolveDecodedPayload } from "@/lib/ttn/decoder";

const receivedTime = sql<Date>`coalesce(${ttnUplinks.receivedAt}, ${ttnUplinks.serverReceivedAt})`;
const readingSelection = {
  id: ttnUplinks.id,
  applicationId: ttnUplinks.applicationId,
  receivedAt: ttnUplinks.receivedAt,
  serverReceivedAt: ttnUplinks.serverReceivedAt,
  fCnt: ttnUplinks.fCnt,
  fPort: ttnUplinks.fPort,
  gatewayId: ttnUplinks.gatewayId,
  rssi: ttnUplinks.rssi,
  snr: ttnUplinks.snr,
  decodedPayload: ttnUplinks.decodedPayload,
  frmPayload: ttnUplinks.frmPayload,
};

type ReadingRow = Pick<typeof ttnUplinks.$inferSelect, keyof typeof readingSelection>;

function serializeReading(row: ReadingRow) {
  return {
    id: row.id.toString(),
    applicationId: row.applicationId,
    receivedAt: (row.receivedAt ?? row.serverReceivedAt).toISOString(),
    serverReceivedAt: row.serverReceivedAt.toISOString(),
    fCnt: row.fCnt?.toString() ?? null,
    fPort: row.fPort,
    gatewayId: row.gatewayId,
    rssi: row.rssi,
    snr: row.snr,
    decodedPayload: resolveDecodedPayload(row),
  };
}

export async function getDeviceReadings(input: {
  deviceId: string;
  applicationId?: string;
  asOf: Date;
  since?: Date;
  until?: Date;
  beforeId?: bigint;
  limit: number;
}) {
  const identity = await resolveDeviceIdentity(input.deviceId, input.applicationId);
  const policy = await getActivityPolicy(identity);
  const deviceFilter = identityFilter(identity);
  const snapshotFilter = and(deviceFilter, lte(ttnUplinks.serverReceivedAt, input.asOf));
  const filters = [snapshotFilter];
  if (input.since) filters.push(gte(receivedTime, input.since));
  if (input.until) filters.push(lte(receivedTime, input.until));
  if (input.beforeId) filters.push(lt(ttnUplinks.id, input.beforeId));

  const [[latest], rows] = await Promise.all([
    db.select(readingSelection).from(ttnUplinks)
      .where(snapshotFilter)
      .orderBy(desc(ttnUplinks.serverReceivedAt), desc(ttnUplinks.id))
      .limit(1),
    db.select(readingSelection).from(ttnUplinks)
      .where(and(...filters))
      .orderBy(desc(ttnUplinks.id))
      .limit(input.limit + 1),
  ]);

  if (!latest) {
    const [device] = await db.select({ id: ttnUplinks.id }).from(ttnUplinks)
      .where(deviceFilter).limit(1);
    if (!device) return null;
  }

  const lastReceivedAt = latest?.serverReceivedAt.toISOString() ?? null;
  const page = rows.slice(0, input.limit);
  const hasMore = rows.length > input.limit;
  return {
    deviceId: input.deviceId,
    asOf: input.asOf.toISOString(),
    status: {
      state: lastReceivedAt === null ? "unknown" : isDeviceOnline(lastReceivedAt, input.asOf.getTime(), policy.onlineWindowSeconds * 1000) ? "online" : "offline",
      lastReceivedAt,
      onlineWindowSeconds: policy.onlineWindowSeconds,
    },
    latest: latest ? serializeReading(latest) : null,
    history: {
      items: page.map(serializeReading),
      hasMore,
      nextBeforeId: hasMore ? page.at(-1)!.id.toString() : null,
    },
  };
}
