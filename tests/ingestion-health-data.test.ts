import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ insert: vi.fn(), select: vi.fn(), execute: vi.fn() }));
vi.mock("@/db", () => ({ db: database }));

import { ttnIngestionHourly } from "@/db/schema";
import { getIngestionHealth, recordIngestionOutcome } from "@/lib/data/ingestion-health";

const dialect = new PgDialect();
const now = new Date("2026-11-03T12:30:00.000Z");
const zero = { accepted: 0, duplicates: 0, invalid: 0, failures: 0 };

function queryResult(rows: unknown[] | Error) {
  const query = {
    from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn(),
    then: (resolve: (value: unknown[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(() => {
      if (rows instanceof Error) throw rows;
      return rows;
    }).then(resolve, reject),
  };
  for (const method of [query.from, query.where, query.orderBy, query.limit]) method.mockReturnValue(query);
  database.select.mockReturnValueOnce(query);
  return query;
}

function healthQueries(hours: unknown[] | Error, first: string | null | Error, last: string | null | Error) {
  return {
    hours: queryResult(hours),
    first: queryResult(first instanceof Error ? first : [{ observationStartedAt: first }]),
    last: queryResult(last instanceof Error ? last : [{ lastStoredUplinkAt: last }]),
  };
}

describe("best-effort ingestion counters", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(["accepted", "duplicates", "invalid", "failures"] as const)("atomically increments only %s in a UTC hour and preserves its first observation", async (outcome) => {
    const upsert = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn<(input: unknown) => { onConflictDoUpdate: typeof upsert }>().mockReturnValue({ onConflictDoUpdate: upsert });
    database.insert.mockReturnValue({ values });
    const observedAt = new Date("2026-11-03T20:43:12.123+08:00");
    await recordIngestionOutcome(outcome, observedAt);
    expect(database.insert).toHaveBeenCalledWith(ttnIngestionHourly);
    expect(values.mock.calls[0]?.[0]).toEqual({
      bucket: new Date("2026-11-03T12:00:00.000Z"), observedAt,
      accepted: outcome === "accepted" ? 1 : 0,
      duplicates: outcome === "duplicates" ? 1 : 0,
      invalid: outcome === "invalid" ? 1 : 0,
      failures: outcome === "failures" ? 1 : 0,
    });
    const conflict = upsert.mock.calls[0]?.[0];
    expect(conflict.target).toBe(ttnIngestionHourly.bucket);
    expect(Object.keys(conflict.set).sort()).toEqual(["observedAt", outcome].sort());
    expect(dialect.sqlToQuery(conflict.set[outcome]).sql).toBe(`"ttn_ingestion_hourly"."${outcome}" + 1`);
    const firstObserved = dialect.sqlToQuery(conflict.set.observedAt);
    expect(firstObserved.sql).toContain('least("ttn_ingestion_hourly"."observed_at",');
    expect(firstObserved.params).toContain(observedAt);
    expect(observedAt.toISOString()).toBe("2026-11-03T12:43:12.123Z");
  });

  it("swallows metric persistence errors and logs no database details", async () => {
    database.insert.mockImplementation(() => { throw new Error("private-postgres-key and payload"); });
    await expect(recordIngestionOutcome("failures", now)).resolves.toBeUndefined();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("metric_write_failed");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private-postgres-key");
  });
});

describe("ingestion health observations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    database.execute.mockResolvedValue({ rows: [{ ready: 1 }] });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it("keeps earlier hours unobserved and exposes partial first-hour coverage", async () => {
    const queries = healthQueries([
      { bucket: new Date("2026-11-03T10:00:00Z"), observedAt: new Date("2026-11-03T10:43:12.123Z"), accepted: 3, duplicates: 2, invalid: 1, failures: 1 },
      { bucket: new Date("2026-11-03T12:00:00Z"), observedAt: new Date("2026-11-03T12:01:00Z"), accepted: 2, duplicates: 0, invalid: 0, failures: 0 },
    ], "2026-11-03T10:43:12.123Z", "2026-11-03T12:28:00.000Z");
    const result = await getIngestionHealth(now);
    expect(result).toMatchObject({
      asOf: "2026-11-03T12:30:00.000Z", windowStart: "2026-11-02T13:00:00.000Z",
      observationStartedAt: "2026-11-03T10:43:12.123Z", observedFrom: "2026-11-03T10:43:12.123Z",
      totals: { accepted: 5, duplicates: 2, invalid: 1, failures: 1 },
      lastStoredUplinkAt: "2026-11-03T12:28:00.000Z", countersAvailable: true, storageAvailable: true,
      database: { ready: true, checkedAt: "2026-11-03T12:30:00.000Z" },
    });
    expect(result.hours).toHaveLength(24);
    expect(result.hours[0]).toMatchObject({ bucket: "2026-11-02T13:00:00.000Z", observedFrom: null, counts: null });
    expect(result.hours[20]).toMatchObject({ bucket: "2026-11-03T09:00:00.000Z", counts: null });
    expect(result.hours[21]).toMatchObject({ bucket: "2026-11-03T10:00:00.000Z", observedFrom: "2026-11-03T10:43:12.123Z", counts: { accepted: 3 } });
    expect(result.hours[22]).toMatchObject({ bucket: "2026-11-03T11:00:00.000Z", observedFrom: "2026-11-03T11:00:00.000Z", counts: zero });
    expect(queries.hours.limit).toHaveBeenCalledWith(24);
    const filter = dialect.sqlToQuery(queries.hours.where.mock.calls[0][0]);
    expect(filter.params).toContain("2026-11-02T13:00:00.000Z");
    expect(filter.params).toContain("2026-11-03T12:00:00.000Z");
  });

  it("reads the earliest actual observation across all counters rather than the visible buckets", async () => {
    const queries = healthQueries([], "2026-08-20T08:17:00.000Z", null);
    const result = await getIngestionHealth(now);
    expect(result.observationStartedAt).toBe("2026-08-20T08:17:00.000Z");
    expect(result.observedFrom).toBe("2026-11-02T13:00:00.000Z");
    expect(result.totals).toEqual(zero);
    expect(result.hours.every((hour) => hour.counts?.accepted === 0)).toBe(true);
    const firstSelection = database.select.mock.calls[1][0];
    expect(dialect.sqlToQuery(firstSelection.observationStartedAt).sql).toBe('min("ttn_ingestion_hourly"."observed_at")');
    expect(dialect.sqlToQuery(queries.first.where.mock.calls[0][0]).params).not.toContain("2026-11-02T13:00:00.000Z");
  });

  it("does not invent measured zeros before the first recorded request", async () => {
    healthQueries([], null, "2026-10-01T00:00:00.000Z");
    const result = await getIngestionHealth(now);
    expect(result).toMatchObject({ countersAvailable: true, observationStartedAt: null, observedFrom: null, totals: null, lastStoredUplinkAt: "2026-10-01T00:00:00.000Z" });
    expect(result.hours.every((hour) => hour.counts === null && hour.observedFrom === null)).toBe(true);
    const lastSelection = database.select.mock.calls[2][0];
    expect(dialect.sqlToQuery(lastSelection.lastStoredUplinkAt).sql).toBe('max("ttn_uplinks"."server_received_at")');
  });

  it("reports unavailable database evidence without fabricated counters or stored-uplink facts", async () => {
    const error = new Error("postgres://private-password");
    database.execute.mockRejectedValue(error);
    healthQueries(error, error, error);
    const result = await getIngestionHealth(now);
    expect(result).toMatchObject({ database: { ready: false }, countersAvailable: false, storageAvailable: false, totals: null, observationStartedAt: null, lastStoredUplinkAt: null });
    expect(result.hours.every((hour) => hour.counts === null)).toBe(true);
    expect(JSON.stringify(result)).not.toContain("private-password");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private-password");
  });

  it.each(["hours", "first"])("keeps readiness and stored facts when the %s counter read fails", async (failed) => {
    const error = new Error("private missing-table details");
    healthQueries(failed === "hours" ? error : [], failed === "first" ? error : "2026-08-20T08:17:00Z", "2026-11-03T12:29:00Z");
    const result = await getIngestionHealth(now);
    expect(result).toMatchObject({ database: { ready: true }, countersAvailable: false, storageAvailable: true, totals: null, lastStoredUplinkAt: "2026-11-03T12:29:00.000Z" });
    expect(result.hours.every((hour) => hour.counts === null)).toBe(true);
  });

  it("keeps request counters available when the independent storage read fails", async () => {
    healthQueries([], "2026-08-20T08:17:00Z", new Error("private storage failure"));
    const result = await getIngestionHealth(now);
    expect(result).toMatchObject({ database: { ready: true }, countersAvailable: true, storageAvailable: false, totals: zero, lastStoredUplinkAt: null });
    expect(dialect.sqlToQuery(database.execute.mock.calls[0][0]).sql).toMatch(/select 1/i);
  });
});
