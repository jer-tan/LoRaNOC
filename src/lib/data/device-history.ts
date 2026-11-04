import "server-only";

import { and, count, desc, gte, lt, lte, max, min, sql } from "drizzle-orm";

import { db } from "@/db";
import { ttnUplinks } from "@/db/schema";
import { buildSensorHistory, HISTORY_PAGE_SIZE, type DeviceHistoryResponse } from "@/lib/sensor-history";
import { resolveDecodedPayload } from "@/lib/ttn/decoder";
import { identityFilter, resolveDeviceIdentity } from "@/lib/device-identity";

const receivedTime = sql<Date>`coalesce(${ttnUplinks.receivedAt}, ${ttnUplinks.serverReceivedAt})`;

export async function getDeviceHistory(input: {
  deviceId: string;
  applicationId?: string;
  since?: Date;
  until?: Date;
  beforeId?: bigint;
  now?: Date;
}): Promise<DeviceHistoryResponse> {
  const asOf = (input.now ?? new Date()).toISOString();
  const deviceFilter = identityFilter(await resolveDeviceIdentity(input.deviceId, input.applicationId));
  const filters = [deviceFilter];
  if (input.since) filters.push(gte(receivedTime, input.since));
  if (input.until) filters.push(lte(receivedTime, input.until));
  if (input.beforeId) filters.push(lt(ttnUplinks.id, input.beforeId));

  const [summaryRows, rows] = await Promise.all([
    db.select({
      firstSeen: min(receivedTime),
      lastSeen: max(receivedTime),
      totalUplinks: count(),
    }).from(ttnUplinks).where(deviceFilter),
    db.select({
      id: ttnUplinks.id,
      receivedAt: receivedTime,
      fCnt: ttnUplinks.fCnt,
      fPort: ttnUplinks.fPort,
      frmPayload: ttnUplinks.frmPayload,
      decodedPayload: ttnUplinks.decodedPayload,
    }).from(ttnUplinks).where(and(...filters)).orderBy(desc(ttnUplinks.id)).limit(HISTORY_PAGE_SIZE + 1),
  ]);

  const summary = summaryRows[0];
  const totalUplinks = Number(summary?.totalUplinks ?? 0);
  const firstSeen = totalUplinks > 0 && summary?.firstSeen ? new Date(summary.firstSeen).toISOString() : null;
  const lastSeen = totalUplinks > 0 && summary?.lastSeen ? new Date(summary.lastSeen).toISOString() : null;
  const page = rows.slice(0, HISTORY_PAGE_SIZE);
  const hasMore = rows.length > HISTORY_PAGE_SIZE;

  return {
    asOf,
    firstSeen,
    lastSeen,
    totalUplinks,
    ...buildSensorHistory(page.map((row) => ({
      id: row.id.toString(),
      receivedAt: new Date(row.receivedAt).toISOString(),
      fCnt: row.fCnt?.toString() ?? null,
      decodedPayload: resolveDecodedPayload(row),
    }))),
    hasMore,
    nextBeforeId: hasMore ? page.at(-1)?.id.toString() ?? null : null,
  };
}
