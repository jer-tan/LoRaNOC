import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ select: vi.fn() }));
vi.mock("@/db", () => ({ db: database }));
vi.mock("@/lib/device-identity", async (original) => ({
  ...await original<typeof import("@/lib/device-identity")>(),
  resolveDeviceIdentity: async (deviceId: string, applicationId?: string) => ({ deviceId, applicationId: applicationId ?? "app-1" }),
  getActivityPolicy: async () => ({ onlineWindowSeconds: 300, maintenance: false }),
}));

import { getDeviceReadings } from "@/lib/data/device-readings";
import { sampleWeatherStationUplinkMessage } from "./fixtures/ttn";

const asOf = new Date("2026-09-12T12:00:00Z");
function row(id: bigint, serverReceivedAt: string, decodedPayload: unknown = { temperature: 21 }) {
  return {
    id, applicationId: "app-1", receivedAt: null, serverReceivedAt: new Date(serverReceivedAt),
    fCnt: 123n, fPort: 10, gatewayId: "gateway-1", rssi: -80, snr: 7,
    decodedPayload, frmPayload: null,
  };
}
function queryResult(rows: unknown[]) {
  const query = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn().mockResolvedValue(rows) };
  for (const method of [query.from, query.where, query.orderBy]) method.mockReturnValue(query);
  database.select.mockReturnValueOnce(query);
  return query;
}

describe("device readings storage", () => {
  beforeEach(() => vi.resetAllMocks());

  it("reads an unfiltered snapshot and pages across all sessions with filters", async () => {
    const latest = row(20n, "2026-09-12T11:59:00Z", { valid: { sht45: false }, message: "sensor unavailable" });
    const rawOnly = { ...row(12n, "2026-09-10T09:00:00Z", null), frmPayload: sampleWeatherStationUplinkMessage().frm_payload };
    const snapshotQuery = queryResult([latest]);
    const pageQuery = queryResult([rawOnly, row(11n, "2026-09-09T09:00:00Z"), row(10n, "2026-09-08T09:00:00Z")]);
    const result = await getDeviceReadings({
      deviceId: "node-1", asOf, since: new Date("2026-09-01T00:00:00Z"),
      until: new Date("2026-09-11T00:00:00Z"), beforeId: 13n, limit: 2,
    });

    expect(result).toMatchObject({
      deviceId: "node-1", asOf: "2026-09-12T12:00:00.000Z",
      status: { state: "online", lastReceivedAt: "2026-09-12T11:59:00.000Z", onlineWindowSeconds: 300 },
      latest: { id: "20", decodedPayload: { valid: { sht45: false }, message: "sensor unavailable" } },
      history: { hasMore: true, nextBeforeId: "11" },
    });
    expect(result?.history.items).toHaveLength(2);
    expect(result?.history.items[0]).toMatchObject({
      id: "12", receivedAt: "2026-09-10T09:00:00.000Z", fCnt: "123",
      decodedPayload: { sht45: { temperature_c: 22.75 } },
    });
    expect(pageQuery.limit).toHaveBeenCalledWith(3);
    expect(snapshotQuery.limit).toHaveBeenCalledWith(1);
    const snapshotFilter = new PgDialect().sqlToQuery(snapshotQuery.where.mock.calls[0][0]);
    const historyFilter = new PgDialect().sqlToQuery(pageQuery.where.mock.calls[0][0]);
    expect(snapshotFilter.sql).toContain('"server_received_at" <=');
    expect(snapshotFilter.params).toContain("node-1");
    expect(snapshotFilter.params).toContain(asOf.toISOString());
    expect(snapshotFilter.sql).not.toContain("coalesce");
    expect(new PgDialect().sqlToQuery(snapshotQuery.orderBy.mock.calls[0][0]).sql).toContain('"server_received_at" desc');
    expect(new PgDialect().sqlToQuery(snapshotQuery.orderBy.mock.calls[0][1]).sql).toContain('"id" desc');
    expect(historyFilter.sql).toMatch(/coalesce\(.+?\) >=/);
    expect(historyFilter.sql).toMatch(/coalesce\(.+?\) <=/);
    expect(historyFilter.params).toContain(13n);
    expect(historyFilter.sql).not.toContain("session_key_id");
  });

  it("reports a device offline at the five-minute boundary and ends pagination", async () => {
    const packet = {
      ...row(9n, "2026-09-12T11:55:00Z"), receivedAt: new Date("2026-09-12T11:54:58Z"),
      fCnt: null, fPort: null, gatewayId: null, rssi: null, snr: null,
    };
    queryResult([packet]);
    queryResult([packet]);
    const result = await getDeviceReadings({ deviceId: "node-1", asOf, limit: 50 });
    expect(result?.status.state).toBe("offline");
    expect(result?.latest).toMatchObject({
      receivedAt: "2026-09-12T11:54:58.000Z", serverReceivedAt: "2026-09-12T11:55:00.000Z", fCnt: null,
    });
    expect(result?.history).toMatchObject({ hasMore: false, nextBeforeId: null });
  });

  it("distinguishes a device with no reading at the requested time from a missing device", async () => {
    queryResult([]);
    queryResult([]);
    queryResult([{ id: 123n }]);
    expect(await getDeviceReadings({ deviceId: "node-1", asOf, limit: 50 })).toMatchObject({
      status: { state: "unknown", lastReceivedAt: null }, latest: null,
      history: { items: [], hasMore: false, nextBeforeId: null },
    });

    queryResult([]);
    queryResult([]);
    queryResult([]);
    expect(await getDeviceReadings({ deviceId: "missing", asOf, limit: 50 })).toBeNull();
  });
});
