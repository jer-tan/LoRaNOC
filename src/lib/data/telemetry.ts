import "server-only";

import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  ilike,
  lt,
  max,
  sql,
} from "drizzle-orm";

import { db } from "@/db";
import { ttnGatewayReceptions, ttnUplinks } from "@/db/schema";
import type {
  DeviceDetail,
  DeviceSummary,
  GatewayReceptionResponse,
  StatsResponse,
  UplinkDetailResponse,
  UplinkListItem,
  UplinkListResponse,
} from "@/lib/api-types";

function toIso(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date.toISOString();
}

function toNumber(value: number | bigint | string | null | undefined) {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

function listItem(row: {
  id: bigint;
  deviceId: string;
  applicationId: string | null;
  receivedAt: Date | null;
  serverReceivedAt: Date;
  gatewayId: string | null;
  fCnt: bigint | null;
  fPort: number | null;
  rssi: number | null;
  snr: number | null;
  decodedPayload: unknown;
}): UplinkListItem {
  return {
    id: row.id.toString(),
    deviceId: row.deviceId,
    applicationId: row.applicationId,
    receivedAt: toIso(row.receivedAt ?? row.serverReceivedAt)!,
    serverReceivedAt: row.serverReceivedAt.toISOString(),
    gatewayId: row.gatewayId,
    fCnt: row.fCnt?.toString() ?? null,
    fPort: row.fPort,
    rssi: row.rssi,
    snr: row.snr,
    decodedPayload: row.decodedPayload,
  };
}

const listSelection = {
  id: ttnUplinks.id,
  deviceId: ttnUplinks.deviceId,
  applicationId: ttnUplinks.applicationId,
  receivedAt: ttnUplinks.receivedAt,
  serverReceivedAt: ttnUplinks.serverReceivedAt,
  gatewayId: ttnUplinks.gatewayId,
  fCnt: ttnUplinks.fCnt,
  fPort: ttnUplinks.fPort,
  rssi: ttnUplinks.rssi,
  snr: ttnUplinks.snr,
  decodedPayload: ttnUplinks.decodedPayload,
};

export async function listUplinks(input: {
  deviceId?: string;
  search?: string;
  limit: number;
  afterId?: bigint;
  beforeId?: bigint;
}): Promise<UplinkListResponse> {
  const filters = [];
  if (input.deviceId) filters.push(eq(ttnUplinks.deviceId, input.deviceId));
  if (input.search) filters.push(ilike(ttnUplinks.deviceId, `%${input.search}%`));
  if (input.afterId) filters.push(gt(ttnUplinks.id, input.afterId));
  if (input.beforeId) filters.push(lt(ttnUplinks.id, input.beforeId));

  const pollingForward = input.afterId !== undefined;
  const rows = await db
    .select(listSelection)
    .from(ttnUplinks)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(pollingForward ? asc(ttnUplinks.id) : desc(ttnUplinks.id))
    .limit(input.limit + 1);

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const items = page.map(listItem);
  if (pollingForward) items.reverse();

  return {
    items,
    hasMore,
    nextAfterId:
      page.length > 0
        ? page.reduce((highest, row) => (row.id > highest ? row.id : highest), page[0].id).toString()
        : input.afterId?.toString() ?? null,
    nextBeforeId:
      page.length > 0
        ? page.reduce((lowest, row) => (row.id < lowest ? row.id : lowest), page[0].id).toString()
        : null,
  };
}

function serializeGateway(row: typeof ttnGatewayReceptions.$inferSelect): GatewayReceptionResponse {
  return {
    id: row.id.toString(),
    gatewayId: row.gatewayId,
    rssi: row.rssi,
    channelRssi: row.channelRssi,
    snr: row.snr,
    receivedAt: toIso(row.receivedAt),
    rawMetadata: row.rawMetadata,
  };
}

export async function getUplinkDetail(id: bigint): Promise<UplinkDetailResponse | null> {
  const [uplink] = await db.select().from(ttnUplinks).where(eq(ttnUplinks.id, id)).limit(1);
  if (!uplink) return null;

  const receptions = await db
    .select()
    .from(ttnGatewayReceptions)
    .where(eq(ttnGatewayReceptions.uplinkId, id))
    .orderBy(desc(ttnGatewayReceptions.rssi), asc(ttnGatewayReceptions.id));

  return {
    ...listItem(uplink),
    devEui: uplink.devEui,
    serverReceivedAt: uplink.serverReceivedAt.toISOString(),
    frmPayload: uplink.frmPayload,
    rawPayload: uplink.rawPayload,
    frequency: uplink.frequency?.toString() ?? null,
    spreadingFactor: uplink.spreadingFactor,
    bandwidth: uplink.bandwidth,
    consumedAirtime: uplink.consumedAirtime,
    createdAt: uplink.createdAt.toISOString(),
    gatewayReceptions: receptions.map(serializeGateway),
  };
}

export async function listDevices(search = ""): Promise<DeviceSummary[]> {
  const rows = await db
    .select({
      deviceId: ttnUplinks.deviceId,
      applicationId: sql<string | null>`(array_agg(${ttnUplinks.applicationId} order by ${ttnUplinks.id} desc))[1]`,
      lastSeen: sql<Date>`(array_agg(coalesce(${ttnUplinks.receivedAt}, ${ttnUplinks.serverReceivedAt}) order by ${ttnUplinks.id} desc))[1]`,
      totalUplinks: count(ttnUplinks.id),
      lastRssi: sql<number | null>`(array_agg(${ttnUplinks.rssi} order by ${ttnUplinks.id} desc))[1]`,
      lastSnr: sql<number | null>`(array_agg(${ttnUplinks.snr} order by ${ttnUplinks.id} desc))[1]`,
      gatewayId: sql<string | null>`(array_agg(${ttnUplinks.gatewayId} order by ${ttnUplinks.id} desc))[1]`,
      latestId: max(ttnUplinks.id),
    })
    .from(ttnUplinks)
    .where(search ? ilike(ttnUplinks.deviceId, `%${search}%`) : undefined)
    .groupBy(ttnUplinks.deviceId)
    .orderBy(desc(max(ttnUplinks.id)))
    .limit(1000);

  return rows.map((row) => ({
    deviceId: row.deviceId,
    applicationId: row.applicationId,
    lastSeen: toIso(row.lastSeen)!,
    totalUplinks: toNumber(row.totalUplinks),
    lastRssi: row.lastRssi === null ? null : Number(row.lastRssi),
    lastSnr: row.lastSnr === null ? null : Number(row.lastSnr),
    gatewayId: row.gatewayId,
  }));
}

export async function getDeviceDetail(deviceId: string): Promise<DeviceDetail | null> {
  const [[latest], [aggregate]] = await Promise.all([
    db
      .select()
      .from(ttnUplinks)
      .where(eq(ttnUplinks.deviceId, deviceId))
      .orderBy(desc(ttnUplinks.id))
      .limit(1),
    db
      .select({
        totalUplinks: count(ttnUplinks.id),
        statusCheckedAt: sql<Date>`now()`,
      })
      .from(ttnUplinks)
      .where(eq(ttnUplinks.deviceId, deviceId)),
  ]);

  if (!latest) return null;

  const latestReceptionIds = db
    .selectDistinctOn([ttnGatewayReceptions.gatewayId], {
      id: ttnGatewayReceptions.id,
    })
    .from(ttnGatewayReceptions)
    .innerJoin(ttnUplinks, eq(ttnGatewayReceptions.uplinkId, ttnUplinks.id))
    .where(eq(ttnUplinks.deviceId, deviceId))
    .orderBy(ttnGatewayReceptions.gatewayId, desc(ttnGatewayReceptions.id))
    .as("latest_device_gateway_receptions");

  const receptionRows = await db
    .select({ reception: ttnGatewayReceptions })
    .from(ttnGatewayReceptions)
    .innerJoin(latestReceptionIds, eq(ttnGatewayReceptions.id, latestReceptionIds.id))
    .orderBy(desc(ttnGatewayReceptions.id))
    .limit(20);

  return {
    deviceId: latest.deviceId,
    applicationId: latest.applicationId,
    devEui: latest.devEui,
    lastSeen: toIso(latest.receivedAt ?? latest.serverReceivedAt)!,
    lastRequestAt: latest.serverReceivedAt.toISOString(),
    statusCheckedAt: toIso(aggregate?.statusCheckedAt)!,
    totalUplinks: toNumber(aggregate?.totalUplinks),
    lastRssi: latest.rssi,
    lastSnr: latest.snr,
    gatewayId: latest.gatewayId,
    latestDecodedPayload: latest.decodedPayload,
    latestUplinkId: latest.id.toString(),
    recentGatewayReceptions: receptionRows.map((row) => serializeGateway(row.reception)),
  };
}

export async function getStats(): Promise<StatsResponse> {
  const [[aggregate], [latest]] = await Promise.all([
    db
      .select({
        totalUplinks: count(ttnUplinks.id),
        deviceCount: countDistinct(ttnUplinks.deviceId),
        lastUplinkAt: max(sql<Date>`coalesce(${ttnUplinks.receivedAt}, ${ttnUplinks.serverReceivedAt})`),
      })
      .from(ttnUplinks),
    db
      .select({ gatewayId: ttnUplinks.gatewayId })
      .from(ttnUplinks)
      .orderBy(desc(ttnUplinks.id))
      .limit(1),
  ]);

  return {
    totalUplinks: toNumber(aggregate?.totalUplinks),
    deviceCount: toNumber(aggregate?.deviceCount),
    lastUplinkAt: toIso(aggregate?.lastUplinkAt),
    recentGateway: latest?.gatewayId ?? null,
  };
}
