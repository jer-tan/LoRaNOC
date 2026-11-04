import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  isNull,
  lt,
  max,
  or,
  sql,
} from "drizzle-orm";

import { db } from "@/db";
import { ttnGatewayReceptions, ttnUplinks } from "@/db/schema";
import { resolveDecodedPayload } from "@/lib/ttn/decoder";
import { getActivityPolicy, identityFilter, resolveDeviceIdentity } from "@/lib/device-identity";
import type {
  DeviceDetail,
  DeviceSummary,
  GatewayReceptionResponse,
  StatsResponse,
  UplinkDetailResponse,
  UplinkListItem,
  UplinkListResponse,
} from "@/lib/api-types";
import {
  AS923_LORA_DATA_RATES,
  deriveAs920923Channel,
  deriveAs923DataRate,
} from "@/lib/lorawan/radio";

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
  frequency: bigint | null;
  spreadingFactor: number | null;
  bandwidth: number | null;
  decodedPayload: unknown;
  frmPayload: string | null;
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
    frequency: row.frequency?.toString() ?? null,
    spreadingFactor: row.spreadingFactor,
    bandwidth: row.bandwidth,
    dataRate: deriveAs923DataRate(row.spreadingFactor, row.bandwidth),
    channel: deriveAs920923Channel(row.frequency),
    decodedPayload: resolveDecodedPayload(row),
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
  frequency: ttnUplinks.frequency,
  spreadingFactor: ttnUplinks.spreadingFactor,
  bandwidth: ttnUplinks.bandwidth,
  decodedPayload: ttnUplinks.decodedPayload,
  frmPayload: ttnUplinks.frmPayload,
};

export async function listUplinks(input: {
  deviceId?: string;
  applicationId?: string;
  search?: string;
  limit: number;
  afterId?: bigint;
  beforeId?: bigint;
}): Promise<UplinkListResponse> {
  const filters = [];
  if (input.deviceId) filters.push(identityFilter(await resolveDeviceIdentity(input.deviceId, input.applicationId))!);
  else if (input.applicationId !== undefined) filters.push(input.applicationId ? eq(ttnUplinks.applicationId, input.applicationId) : isNull(ttnUplinks.applicationId));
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

export async function exportUplinks(input: {
  deviceId?: string;
  applicationId?: string;
  search?: string;
  since?: Date;
  maxRows: number;
  rejectOverflow: boolean;
}) {
  const filters = [];
  if (input.deviceId) filters.push(identityFilter(await resolveDeviceIdentity(input.deviceId, input.applicationId))!);
  else if (input.applicationId !== undefined) filters.push(input.applicationId ? eq(ttnUplinks.applicationId, input.applicationId) : isNull(ttnUplinks.applicationId));
  if (input.search) filters.push(ilike(ttnUplinks.deviceId, `%${input.search}%`));
  if (input.since) {
    filters.push(or(
      gte(ttnUplinks.receivedAt, input.since),
      and(isNull(ttnUplinks.receivedAt), gte(ttnUplinks.serverReceivedAt, input.since)),
    )!);
  }

  const rows = await db
    .select(listSelection)
    .from(ttnUplinks)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(ttnUplinks.id))
    .limit(input.maxRows + (input.rejectOverflow ? 1 : 0));

  const limitExceeded = input.rejectOverflow && rows.length > input.maxRows;
  const items = rows.slice(0, input.maxRows).map(listItem).sort((left, right) => {
    const timeDifference = new Date(left.receivedAt).getTime() - new Date(right.receivedAt).getTime();
    if (timeDifference !== 0) return timeDifference;
    if (BigInt(left.id) === BigInt(right.id)) return 0;
    return BigInt(left.id) < BigInt(right.id) ? -1 : 1;
  });
  return {
    items,
    limitExceeded,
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
    .groupBy(ttnUplinks.applicationId, ttnUplinks.deviceId)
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

export async function getDeviceDetail(deviceId: string, applicationId?: string): Promise<DeviceDetail | null> {
  const identity = await resolveDeviceIdentity(deviceId, applicationId);
  const filter = identityFilter(identity);
  const policy = await getActivityPolicy(identity);
  const [[latest], [aggregate]] = await Promise.all([
    db
      .select()
      .from(ttnUplinks)
      .where(filter)
      .orderBy(desc(ttnUplinks.serverReceivedAt), desc(ttnUplinks.id))
      .limit(1),
    db
      .select({
        totalUplinks: count(ttnUplinks.id),
        statusCheckedAt: sql<Date>`now()`,
      })
      .from(ttnUplinks)
      .where(filter),
  ]);

  if (!latest) return null;

  const latestReceptionIds = db
    .selectDistinctOn([ttnGatewayReceptions.gatewayId], {
      id: ttnGatewayReceptions.id,
    })
    .from(ttnGatewayReceptions)
    .innerJoin(ttnUplinks, eq(ttnGatewayReceptions.uplinkId, ttnUplinks.id))
    .where(filter)
    .orderBy(ttnGatewayReceptions.gatewayId, desc(ttnGatewayReceptions.id))
    .as("latest_device_gateway_receptions");

  const [receptionRows, dataRateRows] = await Promise.all([
    db
      .select({ reception: ttnGatewayReceptions })
      .from(ttnGatewayReceptions)
      .innerJoin(latestReceptionIds, eq(ttnGatewayReceptions.id, latestReceptionIds.id))
      .orderBy(desc(ttnGatewayReceptions.id))
      .limit(20),
    db
      .select({
        spreadingFactor: ttnUplinks.spreadingFactor,
        bandwidth: ttnUplinks.bandwidth,
        frequency: ttnUplinks.frequency,
        uplinkCount: count(ttnUplinks.id),
      })
      .from(ttnUplinks)
      .where(filter)
      .groupBy(ttnUplinks.spreadingFactor, ttnUplinks.bandwidth, ttnUplinks.frequency),
  ]);

  const dataRateCounts = new Map<number, number>();
  const channelCountsByDataRate = new Map<number, Map<string, {
    channel: number | null;
    frequency: string | null;
    uplinkCount: number;
  }>>();
  let unclassifiedDataRateUplinks = 0;
  for (const row of dataRateRows) {
    const uplinkCount = toNumber(row.uplinkCount);
    const dataRate = deriveAs923DataRate(row.spreadingFactor, row.bandwidth);
    if (dataRate === null) {
      unclassifiedDataRateUplinks += uplinkCount;
      continue;
    }
    dataRateCounts.set(dataRate, (dataRateCounts.get(dataRate) ?? 0) + uplinkCount);

    const frequency = row.frequency?.toString() ?? null;
    const channel = deriveAs920923Channel(row.frequency);
    const channelKey = frequency ?? "unknown";
    const channelCounts = channelCountsByDataRate.get(dataRate) ?? new Map();
    const existingChannel = channelCounts.get(channelKey);
    channelCounts.set(channelKey, {
      channel,
      frequency,
      uplinkCount: (existingChannel?.uplinkCount ?? 0) + uplinkCount,
    });
    channelCountsByDataRate.set(dataRate, channelCounts);
  }

  return {
    deviceId: latest.deviceId,
    applicationId: latest.applicationId,
    devEui: latest.devEui,
    lastSeen: toIso(latest.receivedAt ?? latest.serverReceivedAt)!,
    lastRequestAt: latest.serverReceivedAt.toISOString(),
    statusCheckedAt: toIso(aggregate?.statusCheckedAt)!,
    onlineWindowSeconds: policy.onlineWindowSeconds,
    maintenance: policy.maintenance,
    totalUplinks: toNumber(aggregate?.totalUplinks),
    lastRssi: latest.rssi,
    lastSnr: latest.snr,
    gatewayId: latest.gatewayId,
    latestDecodedPayload: resolveDecodedPayload(latest),
    latestUplinkId: latest.id.toString(),
    recentGatewayReceptions: receptionRows.map((row) => serializeGateway(row.reception)),
    dataRateDistribution: AS923_LORA_DATA_RATES.map((definition) => ({
      ...definition,
      uplinkCount: dataRateCounts.get(definition.dataRate) ?? 0,
      channels: Array.from(channelCountsByDataRate.get(definition.dataRate)?.values() ?? [])
        .sort((left, right) => {
          if (left.channel !== null && right.channel !== null) return left.channel - right.channel;
          if (left.channel !== null) return -1;
          if (right.channel !== null) return 1;
          return (left.frequency ?? "").localeCompare(right.frequency ?? "");
        }),
    })),
    unclassifiedDataRateUplinks,
  };
}

export async function getStats(): Promise<StatsResponse> {
  const [[aggregate], [latest]] = await Promise.all([
    db
      .select({
        totalUplinks: count(ttnUplinks.id),
        deviceCount: sql<number>`count(distinct (coalesce(${ttnUplinks.applicationId}, ''), ${ttnUplinks.deviceId}))`,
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
