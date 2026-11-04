import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ select: vi.fn() }));
vi.mock("@/db", () => ({ db: database }));
vi.mock("@/lib/device-identity", async (original) => ({
  ...await original<typeof import("@/lib/device-identity")>(),
  resolveDeviceIdentity: async (deviceId: string, applicationId?: string) => ({ deviceId, applicationId: applicationId ?? "app-1" }),
}));

import { getDeviceHistory } from "@/lib/data/device-history";
import { HISTORY_PAGE_SIZE } from "@/lib/sensor-history";
import { sampleWeatherStationUplinkMessage } from "./fixtures/ttn";

const summary = {
  firstSeen: new Date("2026-09-01T00:00:00Z"),
  lastSeen: new Date("2026-09-12T00:00:00Z"),
  totalUplinks: 2200,
};

function summaryQueryResult(rows: unknown[]) {
  const query = { from: vi.fn(), where: vi.fn().mockResolvedValue(rows) };
  query.from.mockReturnValue(query);
  database.select.mockReturnValueOnce(query);
  return query;
}

function pageQueryResult(rows: unknown[]) {
  const query = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn().mockResolvedValue(rows) };
  for (const method of [query.from, query.where, query.orderBy]) method.mockReturnValue(query);
  database.select.mockReturnValueOnce(query);
  return query;
}

describe("stored device history", () => {
  beforeEach(() => vi.resetAllMocks());

  it("combines uplinks across all sessions and applies device, date, and cursor filters", async () => {
    summaryQueryResult([summary]);
    const sample = sampleWeatherStationUplinkMessage();
    const packets = Array.from({ length: HISTORY_PAGE_SIZE + 1 }, (_, i) => ({
      id: BigInt(3000 - i), receivedAt: new Date("2026-09-12T00:00:00Z"), fCnt: BigInt(i),
      fPort: 10, frmPayload: sample.frm_payload, decodedPayload: i === 0 ? null : { temperature: i },
    }));
    const pageQuery = pageQueryResult(packets);
    const since = new Date("2026-09-01T00:00:00Z");
    const now = new Date("2026-09-12T01:00:00Z");
    const result = await getDeviceHistory({ deviceId: "node-1", since, beforeId: 3001n, now });

    expect(pageQuery.limit).toHaveBeenCalledWith(HISTORY_PAGE_SIZE + 1);
    const filter = new PgDialect().sqlToQuery(pageQuery.where.mock.calls[0][0]);
    expect(filter.sql).not.toContain("session_key_id");
    expect(filter.params).toContain("node-1");
    expect(filter.params).toContain(3001n);
    expect(result.points).toHaveLength(HISTORY_PAGE_SIZE);
    expect(result).toMatchObject({
      asOf: "2026-09-12T01:00:00.000Z",
      firstSeen: "2026-09-01T00:00:00.000Z",
      lastSeen: "2026-09-12T00:00:00.000Z",
      totalUplinks: 2200,
      hasMore: true,
      nextBeforeId: "1001",
    });
    expect(result.points.find((point) => point.id === "3000")?.values["sht45.temperature_c"]).toBe(22.75);
  });

  it("returns empty history when no uplinks are stored for the device", async () => {
    summaryQueryResult([{ firstSeen: null, lastSeen: null, totalUplinks: 0 }]);
    pageQueryResult([]);
    const result = await getDeviceHistory({ deviceId: "missing" });
    expect(result).toMatchObject({
      firstSeen: null,
      lastSeen: null,
      totalUplinks: 0,
      points: [],
      metrics: [],
      hasMore: false,
      nextBeforeId: null,
    });
    expect(database.select).toHaveBeenCalledTimes(2);
  });
});
