import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("@/db", () => ({ db: database }));

import { getGateway, listGateways } from "@/lib/data/gateways";

const asOf = new Date("2026-11-03T12:30:00Z");
const summary = {
  gatewayId: "roof-gateway", lastObservedAt: "2026-11-03T12:20:00Z",
  receptionCount: "5", uplinkCount: "3", deviceCount: "2", averageRssi: "-81.5", averageSnr: "4.5",
};

function compiledQueries() {
  return database.execute.mock.calls.map(([query]) => new PgDialect().sqlToQuery(query));
}

describe("gateway traffic data", () => {
  beforeEach(() => vi.resetAllMocks());

  it("keeps unknown IDs separate from a gateway named unknown and serializes exact aggregate counts", async () => {
    database.execute.mockResolvedValueOnce({ rows: [
      { ...summary, gatewayId: null }, { ...summary, gatewayId: "unknown" },
    ] }).mockResolvedValueOnce({ rows: [{ total: "2", receptionCount: "10", uplinkCount: "3", deviceCount: "2" }] });

    const result = await listGateways({ page: 1, pageSize: 25, search: "" }, asOf);

    expect(result).toMatchObject({
      total: 2, page: 1, pageSize: 25, asOf: "2026-11-03T12:30:00.000Z",
      windowStart: "2026-11-02T12:30:00.000Z", windowEnd: "2026-11-03T12:30:00.000Z",
      summary: { receptionCount: 10, uplinkCount: 3, deviceCount: 2 },
    });
    expect(result.items).toEqual([
      expect.objectContaining({ key: "unknown", gatewayId: null, receptionCount: 5, uplinkCount: 3, deviceCount: 2 }),
      expect.objectContaining({ key: "id:unknown", gatewayId: "unknown" }),
    ]);
  });

  it("uses reception time with application receipt fallback and one half-open trailing window", async () => {
    database.execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ total: 0, receptionCount: 0, uplinkCount: 0, deviceCount: 0 }] });

    await listGateways({ page: 2, pageSize: 10, search: "roof' OR 1=1" }, asOf);

    for (const query of compiledQueries()) {
      expect(query.sql).toMatch(/coalesce\("ttn_gateway_receptions"\."received_at",\s*"ttn_uplinks"\."server_received_at"\)/i);
      expect(query.sql).not.toContain('"ttn_uplinks"."received_at"');
      expect(query.sql).toMatch(/observed_at\s*</);
      expect(query.sql).toMatch(/observed_at\s*>=/);
      expect(query.params).toContainEqual(asOf.toISOString());
      expect(query.params).toContainEqual("2026-11-02T12:30:00.000Z");
      expect(query.params).toContain("%roof' OR 1=1%");
      expect(query.sql).not.toContain("roof' OR 1=1");
      expect(query.sql).toMatch(/count\(distinct\s*\(application_id,\s*device_id\)\)/i);
      expect(query.sql).toMatch(/count\(distinct uplink_id\)/i);
    }
    expect(compiledQueries()[0].params.slice(-2)).toEqual([10, 10]);
  });

  it("retains idle gateways with zero window counts and their historical last observed reception", async () => {
    database.execute.mockResolvedValueOnce({ rows: [{ ...summary, lastObservedAt: "2026-10-01T00:00:00Z", receptionCount: 0, uplinkCount: 0, deviceCount: 0, averageRssi: null, averageSnr: null }] })
      .mockResolvedValueOnce({ rows: [{ total: 1, receptionCount: 0, uplinkCount: 0, deviceCount: 0 }] });
    const result = await listGateways({ page: 1, pageSize: 25, search: "" }, asOf);
    expect(result.items[0]).toMatchObject({ lastObservedAt: "2026-10-01T00:00:00.000Z", receptionCount: 0, averageRssi: null });
    expect(compiledQueries()[0].sql).toMatch(/filter\s*\(where observed_at >=/i);
  });

  it("bounds the detail device page while preserving the full distinct-device total", async () => {
    database.execute.mockResolvedValueOnce({ rows: [summary] })
      .mockResolvedValueOnce({ rows: [{ hour: "2026-11-03T12:00:00Z", receptionCount: 5, uplinkCount: 3, deviceCount: 2, averageRssi: -81.5, averageSnr: 4.5 }] })
      .mockResolvedValueOnce({ rows: [{ applicationId: "other-app", deviceId: "same-node", lastObservedAt: "2026-11-03T12:20:00Z", receptionCount: 2, uplinkCount: 2, averageRssi: -85, averageSnr: 3 }] });

    const result = await getGateway("roof-gateway", asOf, { page: 2, pageSize: 1 });

    expect(result).toMatchObject({
      key: "id:roof-gateway", deviceCount: 2,
      devices: { total: 2, page: 2, pageSize: 1, items: [{ applicationId: "other-app", deviceId: "same-node" }] },
    });
    expect(result!.hourly).toHaveLength(25);
    expect(result!.hourly[0]).toMatchObject({ hour: "2026-11-02T12:00:00.000Z", receptionCount: 0, averageRssi: null });
    expect(result!.hourly[24]).toMatchObject({ hour: "2026-11-03T12:00:00.000Z", receptionCount: 5, deviceCount: 2 });

    const queries = compiledQueries();
    expect(queries[2].sql).toMatch(/group by application_id, device_id/i);
    expect(queries[2].params.slice(-2)).toEqual([1, 1]);
    for (const query of queries) {
      expect(query.params).toContain("roof-gateway");
      expect(query.params).toContain(asOf.toISOString());
    }
    for (const query of queries.slice(1)) expect(query.params).toContain("2026-11-02T12:30:00.000Z");
  });

  it("queries the missing-ID category with IS NULL and returns null for a never-observed gateway", async () => {
    database.execute.mockResolvedValue({ rows: [{ ...summary, lastObservedAt: null, receptionCount: 0 }] });
    expect(await getGateway(null, asOf)).toBeNull();
    expect(compiledQueries()[0].sql).toMatch(/gateway_id\s+is null/i);
    expect(database.execute).toHaveBeenCalledTimes(1);
  });
});
