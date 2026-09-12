import "server-only";

import { and, count, desc, eq, gte, lt, lte, max, min, sql } from "drizzle-orm";

import { db } from "@/db";
import { ttnUplinks } from "@/db/schema";
import { buildSensorHistory, HISTORY_PAGE_SIZE, SESSION_LIST_SIZE, type DeviceHistoryResponse } from "@/lib/sensor-history";
import { resolveDecodedPayload } from "@/lib/ttn/decoder";

// The original TTN request retains session identifiers for historical rows.
// Hash the application and session identifiers into a short, URL-safe selector.
// Missing identifiers are explicitly unassigned, never inferred from FCnt resets.
const sessionIdentifier = sql<string>`case
  when jsonb_typeof(${ttnUplinks.rawPayload}->'uplink_message'->'session_key_id') = 'string'
    and length(${ttnUplinks.rawPayload}->'uplink_message'->>'session_key_id') > 0
  then md5(jsonb_build_array(${ttnUplinks.applicationId}, ${ttnUplinks.rawPayload}->'uplink_message'->>'session_key_id')::text)
  else 'unknown' end`;
const receivedTime = sql<Date>`coalesce(${ttnUplinks.receivedAt}, ${ttnUplinks.serverReceivedAt})`;

export async function getDeviceHistory(input: {
  deviceId: string;
  sessionId?: string;
  since?: Date;
  until?: Date;
  beforeId?: bigint;
}): Promise<DeviceHistoryResponse> {
  const sessionRows = await db.select({
    id: sessionIdentifier,
    firstSeen: min(receivedTime),
    lastSeen: max(receivedTime),
    uplinkCount: count(),
    latestId: max(ttnUplinks.id),
  }).from(ttnUplinks)
    .where(eq(ttnUplinks.deviceId, input.deviceId))
    .groupBy(sessionIdentifier)
    .orderBy(desc(max(ttnUplinks.id)))
    .limit(SESSION_LIST_SIZE + 1);

  const sessions = sessionRows.slice(0, SESSION_LIST_SIZE).map((row) => ({
    id: row.id,
    identified: row.id !== "unknown",
    firstSeen: new Date(row.firstSeen!).toISOString(),
    lastSeen: new Date(row.lastSeen!).toISOString(),
    uplinkCount: Number(row.uplinkCount),
  }));
  const selectedSessionId = input.sessionId ?? sessions[0]?.id ?? null;
  const base = { sessions, hasMoreSessions: sessionRows.length > SESSION_LIST_SIZE, selectedSessionId };
  if (selectedSessionId === null) return { ...base, points: [], metrics: [], hasMore: false, nextBeforeId: null };

  const filters = [eq(ttnUplinks.deviceId, input.deviceId), eq(sessionIdentifier, selectedSessionId)];
  if (input.since) filters.push(gte(receivedTime, input.since));
  if (input.until) filters.push(lte(receivedTime, input.until));
  if (input.beforeId) filters.push(lt(ttnUplinks.id, input.beforeId));
  const rows = await db.select({
    id: ttnUplinks.id,
    receivedAt: receivedTime,
    fCnt: ttnUplinks.fCnt,
    fPort: ttnUplinks.fPort,
    frmPayload: ttnUplinks.frmPayload,
    decodedPayload: ttnUplinks.decodedPayload,
  }).from(ttnUplinks).where(and(...filters)).orderBy(desc(ttnUplinks.id)).limit(HISTORY_PAGE_SIZE + 1);
  const page = rows.slice(0, HISTORY_PAGE_SIZE);
  return {
    ...base,
    ...buildSensorHistory(page.map((row) => ({
      id: row.id.toString(),
      receivedAt: new Date(row.receivedAt).toISOString(),
      fCnt: row.fCnt?.toString() ?? null,
      decodedPayload: resolveDecodedPayload(row),
    }))),
    hasMore: rows.length > HISTORY_PAGE_SIZE,
    nextBeforeId: page.at(-1)?.id.toString() ?? null,
  };
}
