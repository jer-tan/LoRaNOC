import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ select: vi.fn() }));
vi.mock("@/db", () => ({ db: database }));

import { getDeviceHistory } from "@/lib/data/device-history";
import { HISTORY_PAGE_SIZE } from "@/lib/sensor-history";
import { sampleWeatherStationUplinkMessage } from "./fixtures/ttn";

const session = { id: "a".repeat(32), firstSeen: "2026-09-01T00:00:00Z", lastSeen: "2026-09-12T00:00:00Z", uplinkCount: 2200, latestId: 2200n };
function queryResult(rows: unknown[]) {
  const query = { from: vi.fn(), where: vi.fn(), groupBy: vi.fn(), orderBy: vi.fn(), limit: vi.fn().mockResolvedValue(rows) };
  for (const method of [query.from, query.where, query.groupBy, query.orderBy]) method.mockReturnValue(query);
  database.select.mockReturnValueOnce(query);
  return query;
}

describe("stored device history", () => {
  beforeEach(() => vi.resetAllMocks());

  it("bounds history and applies the device, actual session, date, and cursor filters", async () => {
    queryResult([session]);
    const sample = sampleWeatherStationUplinkMessage();
    const packets = Array.from({ length: HISTORY_PAGE_SIZE + 1 }, (_, i) => ({
      id: BigInt(3000 - i), receivedAt: new Date("2026-09-12T00:00:00Z"), fCnt: BigInt(i),
      fPort: 10, frmPayload: sample.frm_payload, decodedPayload: i === 0 ? null : { temperature: i },
    }));
    const pageQuery = queryResult(packets);
    const since = new Date("2026-09-01T00:00:00Z");
    const result = await getDeviceHistory({ deviceId: "node-1", sessionId: session.id, since, beforeId: 3001n });
    expect(pageQuery.limit).toHaveBeenCalledWith(HISTORY_PAGE_SIZE + 1);
    const filter = new PgDialect().sqlToQuery(pageQuery.where.mock.calls[0][0]);
    expect(filter.sql).toContain("session_key_id");
    expect(filter.params).toContain("node-1");
    expect(filter.params).toContain(session.id);
    expect(filter.params).toContain(3001n);
    expect(result.points).toHaveLength(HISTORY_PAGE_SIZE);
    expect(result).toMatchObject({ selectedSessionId: session.id, hasMore: true, nextBeforeId: "1001" });
    expect(result.points.find((point) => point.id === "3000")?.values["sht45.temperature_c"]).toBe(22.75);
  });

  it("defaults to the most recently observed session and labels unassigned records", async () => {
    queryResult([{ ...session, id: "unknown" }, session]);
    queryResult([]);
    const result = await getDeviceHistory({ deviceId: "node-1" });
    expect(result.selectedSessionId).toBe("unknown");
    expect(result.sessions.map((item) => item.identified)).toEqual([false, true]);
  });

  it("returns empty history when no sessions are stored", async () => {
    queryResult([]);
    expect(await getDeviceHistory({ deviceId: "missing" })).toMatchObject({ sessions: [], points: [], selectedSessionId: null, hasMore: false });
    expect(database.select).toHaveBeenCalledTimes(1);
  });
});
