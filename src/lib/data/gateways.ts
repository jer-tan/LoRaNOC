import "server-only";

import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { ttnGatewayReceptions, ttnUplinks } from "@/db/schema";
import { OperationsError } from "@/lib/operations-error";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
}).strict();
const gatewayQuerySchema = paginationSchema.extend({ search: z.string().trim().max(255).default("") });
const asOfSchema = z.iso.datetime({ offset: true }).transform((value) => new Date(value)).refine((value) => value.getTime() <= Date.now(), "Choose a snapshot at or before now.").optional();

export type GatewayQuery = z.infer<typeof gatewayQuerySchema>;
export type GatewayDeviceQuery = z.infer<typeof paginationSchema>;

export interface GatewayCounts {
  receptionCount: number;
  uplinkCount: number;
  deviceCount: number;
}

export interface GatewaySignal {
  averageRssi: number | null;
  averageSnr: number | null;
}

export interface GatewaySummary extends GatewayCounts, GatewaySignal {
  /** Collision-safe route key: `unknown` for missing IDs, otherwise `id:<gateway ID>`. */
  key: string;
  gatewayId: string | null;
  lastObservedAt: string;
}

interface GatewayWindow {
  asOf: string;
  windowStart: string;
  windowEnd: string;
}

export interface GatewayListResponse extends GatewayWindow {
  items: GatewaySummary[];
  total: number;
  page: number;
  pageSize: number;
  summary: GatewayCounts;
}

export interface GatewayHourlyActivity extends GatewayCounts, GatewaySignal {
  /** UTC hour; the first and last bucket can cover only part of that hour. */
  hour: string;
}

export interface GatewayDevice extends GatewaySignal {
  applicationId: string | null;
  deviceId: string;
  lastObservedAt: string;
  receptionCount: number;
  uplinkCount: number;
}

export interface GatewayDetailResponse extends GatewaySummary, GatewayWindow {
  hourly: GatewayHourlyActivity[];
  devices: { items: GatewayDevice[]; total: number; page: number; pageSize: number };
}

function requestParameters(params: URLSearchParams, allowedKeys: string[]) {
  const result: Record<string, string> = Object.create(null);
  for (const [key, value] of params) {
    if (!allowedKeys.includes(key)) throw new OperationsError(400, "invalid-parameters", "Use only the supported gateway filters.");
    if (Object.hasOwn(result, key)) throw new OperationsError(400, "invalid-parameters", "Supply each gateway filter once.");
    result[key] = value;
  }
  return result;
}

export function parseGatewayListRequest(params: URLSearchParams) {
  const schema = gatewayQuerySchema.extend({ asOf: asOfSchema });
  const parsed = schema.parse(requestParameters(params, Object.keys(schema.shape)));
  const { asOf = new Date(), ...query } = parsed;
  return { query, asOf };
}

export function parseGatewayDetailRequest(key: string, params: URLSearchParams) {
  const parsedKey = z.union([
    z.literal("unknown"),
    z.string().startsWith("id:").min(4).max(258),
  ]).parse(key);
  const gatewayId = parsedKey === "unknown" ? null : z.string().trim().min(1).max(255).parse(parsedKey.slice(3));
  const schema = paginationSchema.extend({ asOf: asOfSchema });
  const { asOf = new Date(), ...query } = schema.parse(requestParameters(params, Object.keys(schema.shape)));
  return { gatewayId, query, asOf };
}

type AggregateRow = Record<string, unknown> & {
  receptionCount: number | string;
  uplinkCount: number | string;
  deviceCount: number | string;
  averageRssi: number | string | null;
  averageSnr: number | string | null;
};
type SummaryRow = AggregateRow & { gatewayId: string | null; lastObservedAt: string | Date | null };
type DeviceRow = Record<string, unknown> & Pick<AggregateRow, "receptionCount" | "uplinkCount" | "averageRssi" | "averageSnr"> & {
  applicationId: string | null;
  deviceId: string;
  lastObservedAt: string | Date;
};

function iso(value: string | Date) { return new Date(value).toISOString(); }
function signal(row: Pick<AggregateRow, "averageRssi" | "averageSnr">): GatewaySignal {
  return {
    averageRssi: row.averageRssi == null ? null : Number(row.averageRssi),
    averageSnr: row.averageSnr == null ? null : Number(row.averageSnr),
  };
}
function counts(row?: Partial<AggregateRow>): GatewayCounts {
  return { receptionCount: Number(row?.receptionCount ?? 0), uplinkCount: Number(row?.uplinkCount ?? 0), deviceCount: Number(row?.deviceCount ?? 0) };
}
function summary(row: SummaryRow, gatewayId = row.gatewayId): GatewaySummary {
  return { key: gatewayId === null ? "unknown" : `id:${gatewayId}`, gatewayId, lastObservedAt: iso(row.lastObservedAt!), ...counts(row), ...signal(row) };
}
function windowAt(asOf: Date): GatewayWindow {
  return { asOf: asOf.toISOString(), windowStart: new Date(asOf.getTime() - DAY).toISOString(), windowEnd: asOf.toISOString() };
}

/** Keep historical IDs visible, but never count traffic outside the requested snapshot. */
function receptionSource(asOf: string, filter: SQL = sql`true`) {
  return sql`source as (
    select ${ttnGatewayReceptions.gatewayId} as gateway_id,
      ${ttnGatewayReceptions.uplinkId} as uplink_id,
      ${ttnUplinks.applicationId} as application_id, ${ttnUplinks.deviceId} as device_id,
      ${ttnGatewayReceptions.rssi} as rssi, ${ttnGatewayReceptions.snr} as snr,
      coalesce(${ttnGatewayReceptions.receivedAt}, ${ttnUplinks.serverReceivedAt}) as observed_at
    from ${ttnGatewayReceptions}
    inner join ${ttnUplinks} on ${ttnGatewayReceptions.uplinkId} = ${ttnUplinks.id}
  ), receptions as (
    select * from source where observed_at < ${asOf} and ${filter}
  )`;
}

function windowCounts(start: string) {
  // Composite DISTINCT preserves unspecified application IDs and separates equal device names.
  return sql`count(*) filter (where observed_at >= ${start}) as "receptionCount",
    count(distinct uplink_id) filter (where observed_at >= ${start}) as "uplinkCount",
    count(distinct (application_id, device_id)) filter (where observed_at >= ${start}) as "deviceCount"`;
}

function windowSignal(start: string) {
  return sql`avg(rssi) filter (where observed_at >= ${start}) as "averageRssi",
    avg(snr) filter (where observed_at >= ${start}) as "averageSnr"`;
}

export async function listGateways(input: GatewayQuery, asOf = new Date()): Promise<GatewayListResponse> {
  const query = gatewayQuerySchema.parse(input);
  const window = windowAt(asOf);
  const search = query.search.replace(/[\\%_]/g, "\\$&");
  const filter = search ? sql`coalesce(gateway_id, 'Unknown gateway ID') ilike ${`%${search}%`}` : sql`true`;
  const source = receptionSource(window.asOf, filter);
  const [page, totals] = await Promise.all([
    db.execute<SummaryRow>(sql`with ${source}
      select gateway_id as "gatewayId", max(observed_at) as "lastObservedAt",
        ${windowCounts(window.windowStart)}, ${windowSignal(window.windowStart)}
      from receptions group by gateway_id
      order by max(observed_at) desc, gateway_id asc nulls last
      limit ${query.pageSize} offset ${(query.page - 1) * query.pageSize}`),
    db.execute<AggregateRow & { total: number | string }>(sql`with ${source},
      gateway_ids as (select gateway_id from receptions group by gateway_id)
      select (select count(*) from gateway_ids) as total, ${windowCounts(window.windowStart)} from receptions`),
  ]);
  return { ...window, items: page.rows.map((row) => summary(row)), total: Number(totals.rows[0]?.total ?? 0), page: query.page, pageSize: query.pageSize, summary: counts(totals.rows[0]) };
}

export async function getGateway(gatewayId: string | null, asOf = new Date(), input: GatewayDeviceQuery = { page: 1, pageSize: 25 }): Promise<GatewayDetailResponse | null> {
  if (gatewayId !== null) z.string().min(1).max(255).parse(gatewayId);
  const query = paginationSchema.parse(input);
  const window = windowAt(asOf);
  const filter = gatewayId === null ? sql`gateway_id is null` : sql`gateway_id = ${gatewayId}`;
  const source = receptionSource(window.asOf, filter);
  const aggregate = await db.execute<SummaryRow>(sql`with ${source}
    select max(observed_at) as "lastObservedAt", ${windowCounts(window.windowStart)}, ${windowSignal(window.windowStart)} from receptions`);
  const row = aggregate.rows[0];
  if (!row?.lastObservedAt) return null;

  const [activity, devices] = await Promise.all([
    db.execute<AggregateRow & { hour: string | Date }>(sql`with ${source}
      select date_trunc('hour', observed_at at time zone 'UTC') at time zone 'UTC' as hour,
        count(*) as "receptionCount", count(distinct uplink_id) as "uplinkCount",
        count(distinct (application_id, device_id)) as "deviceCount", avg(rssi) as "averageRssi", avg(snr) as "averageSnr"
      from receptions where observed_at >= ${window.windowStart} group by hour order by hour`),
    db.execute<DeviceRow>(sql`with ${source}
      select application_id as "applicationId", device_id as "deviceId", max(observed_at) as "lastObservedAt",
        count(*) as "receptionCount", count(distinct uplink_id) as "uplinkCount", avg(rssi) as "averageRssi", avg(snr) as "averageSnr"
      from receptions where observed_at >= ${window.windowStart} group by application_id, device_id
      order by max(observed_at) desc, application_id asc nulls first, device_id asc
      limit ${query.pageSize} offset ${(query.page - 1) * query.pageSize}`),
  ]);

  const byHour = new Map(activity.rows.map((hour) => [iso(hour.hour), hour]));
  const hourly: GatewayHourlyActivity[] = [];
  for (let time = Math.floor(Date.parse(window.windowStart) / HOUR) * HOUR; time < asOf.getTime(); time += HOUR) {
    const hour = new Date(time).toISOString();
    const bucket = byHour.get(hour);
    hourly.push({ hour, ...counts(bucket), ...(bucket ? signal(bucket) : { averageRssi: null, averageSnr: null }) });
  }
  return {
    ...summary(row, gatewayId), ...window, hourly,
    devices: {
      items: devices.rows.map((device) => ({ applicationId: device.applicationId, deviceId: device.deviceId, lastObservedAt: iso(device.lastObservedAt!), receptionCount: Number(device.receptionCount), uplinkCount: Number(device.uplinkCount), ...signal(device) })),
      total: Number(row.deviceCount), page: query.page, pageSize: query.pageSize,
    },
  };
}
