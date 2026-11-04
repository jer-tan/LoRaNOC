import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ select: vi.fn(), selectDistinct: vi.fn(), loadFleetSnapshot: vi.fn() }));
vi.mock("@/db", () => ({ db: { select: mocks.select, selectDistinct: mocks.selectDistinct } }));
vi.mock("@/lib/data/fleet", () => ({ loadFleetSnapshot: mocks.loadFleetSnapshot }));

import { deviceInventory } from "@/db/schema";
import { getResearch, listResearchDevices } from "@/lib/data/research";
import type { ResearchSelection } from "@/lib/research";
import { sampleWeatherStationUplinkMessage } from "./fixtures/ttn";

const selection: ResearchSelection = {
  devices: [{ applicationId: "weather", deviceId: "node-1" }, { applicationId: null, deviceId: "node-1" }],
  metric: "sht45.temperature_c", since: "2026-11-01T00:00:00.000Z", until: "2026-11-02T00:00:00.000Z",
};

function sourceQuery(rows: unknown[], distinct = false) {
  const query = { from: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn().mockResolvedValue(rows) };
  for (const method of [query.from, query.where, query.orderBy]) method.mockReturnValue(query);
  (distinct ? mocks.selectDistinct : mocks.select).mockReturnValueOnce(query);
  return query;
}

describe("stored research comparisons", () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.loadFleetSnapshot.mockResolvedValue([]); });

  it("bounds the combined scoped source set and reuses fallback decoding", async () => {
    const packet = sampleWeatherStationUplinkMessage();
    const query = sourceQuery([{
      id: 1n, applicationId: "weather", deviceId: "node-1", receivedAt: new Date(selection.since),
      serverReceivedAt: new Date("2026-11-01T00:00:01Z"), fPort: 10, frmPayload: packet.frm_payload, decodedPayload: null,
    }]);
    sourceQuery([]);
    const result = await getResearch(selection, new Date("2026-11-03T00:00:00Z"));
    const filter = new PgDialect().sqlToQuery(query.where.mock.calls[0][0]);
    expect(query.limit).toHaveBeenCalledWith(10001);
    expect(filter.sql).toContain('coalesce("ttn_uplinks"."application_id", \'\')');
    expect(filter.sql).toContain('coalesce("ttn_uplinks"."received_at", "ttn_uplinks"."server_received_at")');
    expect(filter.sql).toContain(" >= ");
    expect(filter.sql).toContain(" < ");
    expect(filter.params).toEqual(["node-1", "weather", "node-1", "", new Date("2026-11-01T00:00:00Z"), new Date("2026-11-02T00:00:00Z")]);
    expect(result).toMatchObject({
      asOf: "2026-11-03T00:00:00.000Z", sourceCount: 1,
      measurements: [{ applicationId: "weather", deviceId: "node-1", value: 22.75, validity: "valid", serverReceivedAt: "2026-11-01T00:00:01.000Z" }],
    });
    expect(result.devices[1]).toMatchObject({ applicationId: null, receivedUplinks: 0, coverage: null });
  });

  it("reads only selected inventory metadata with an explicit four-device bound", async () => {
    sourceQuery([]);
    const inventory = sourceQuery([
      { applicationId: "weather", deviceId: "node-1", displayName: "Roof", site: "North", expectedIntervalSeconds: 3600, registeredAt: new Date(selection.since) },
    ]);
    const result = await getResearch(selection);
    expect(inventory.where).toHaveBeenCalledOnce();
    const filter = new PgDialect().sqlToQuery(inventory.where.mock.calls[0][0]);
    expect(inventory.from).toHaveBeenCalledWith(deviceInventory);
    expect(inventory.limit).toHaveBeenCalledWith(2);
    expect(filter.sql).toContain('"device_inventory"."application_id" =');
    expect(filter.params).toEqual(["node-1", "weather", "node-1", ""]);
    expect(Object.keys(mocks.select.mock.calls[1][0]).sort()).toEqual(["applicationId", "deviceId", "displayName", "expectedIntervalSeconds", "registeredAt", "site"]);
    expect(mocks.loadFleetSnapshot).not.toHaveBeenCalled();
    expect(result.devices[0]).toMatchObject({ site: "North", coverage: { expectedSlots: 24 } });
    expect(result.devices[1]).toMatchObject({ site: "", coverage: null });
  });

  it("rejects the extra row before any incomplete comparison or metadata lookup", async () => {
    sourceQuery(Array.from({ length: 10001 }, () => ({})));
    await expect(getResearch(selection)).rejects.toMatchObject({ status: 422, code: "research-source-limit" });
    expect(mocks.select).toHaveBeenCalledTimes(1);
    expect(mocks.loadFleetSnapshot).not.toHaveBeenCalled();
  });

  it("validates the selection before accessing stored data", async () => {
    await expect(getResearch({ ...selection, metric: "unrecognized" })).rejects.toMatchObject({ status: 400 });
    expect(mocks.select).not.toHaveBeenCalled();
  });
});

describe("bounded research device choices", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("unions normalized scoped identities with name and site metadata only", async () => {
    const inventory = sourceQuery([
      { applicationId: "weather", deviceId: "node-1", displayName: "Roof", site: "North" },
      { applicationId: "planned", deviceId: "node-2", displayName: "Canopy", site: "Garden" },
    ]);
    const observed = sourceQuery([
      { applicationId: "weather", deviceId: "node-1" },
      { applicationId: "", deviceId: "node-1" },
    ], true);
    const asOf = new Date("2026-11-03T00:00:00Z");
    const result = await listResearchDevices(asOf);
    expect(result).toHaveLength(3);
    expect(result).toEqual(expect.arrayContaining([
      { key: '["weather","node-1"]', applicationId: "weather", deviceId: "node-1", inventory: { displayName: "Roof", site: "North" } },
      { key: '["","node-1"]', applicationId: null, deviceId: "node-1", inventory: null },
      { key: '["planned","node-2"]', applicationId: "planned", deviceId: "node-2", inventory: { displayName: "Canopy", site: "Garden" } },
    ]));
    expect(inventory.limit).toHaveBeenCalledWith(1001);
    expect(observed.limit).toHaveBeenCalledWith(1001);
    expect(Object.keys(mocks.select.mock.calls[0][0]).sort()).toEqual(["applicationId", "deviceId", "displayName", "site"]);
    expect(Object.keys(mocks.selectDistinct.mock.calls[0][0]).sort()).toEqual(["applicationId", "deviceId"]);
    const normalizedScope = new PgDialect().sqlToQuery(mocks.selectDistinct.mock.calls[0][0].applicationId);
    expect(normalizedScope.sql).toContain('coalesce("ttn_uplinks"."application_id", \'\')');
    const filter = new PgDialect().sqlToQuery(observed.where.mock.calls[0][0]);
    expect(filter.sql).toContain('"ttn_uplinks"."server_received_at" <=');
    expect(filter.params).toEqual(["2026-11-03T00:00:00.000Z"]);
    expect(mocks.loadFleetSnapshot).not.toHaveBeenCalled();
  });

  it.each(["inventory", "observed", "union"])("rejects %s overflow instead of presenting a partial selector", async (overflow) => {
    const registeredCount = overflow === "inventory" ? 1001 : overflow === "union" ? 600 : 0;
    const observedCount = overflow === "observed" ? 1001 : overflow === "union" ? 600 : 0;
    sourceQuery(Array.from({ length: registeredCount }, (_, index) => ({ applicationId: "weather", deviceId: `registered-${index}`, displayName: "", site: "" })));
    sourceQuery(Array.from({ length: observedCount }, (_, index) => ({ applicationId: "weather", deviceId: `observed-${index}` })), true);
    await expect(listResearchDevices()).rejects.toMatchObject({ status: 422, code: "research-device-choice-limit" });
  });

  it("accepts exactly 1000 union identities and deduplicates overlap before counting", async () => {
    sourceQuery(Array.from({ length: 600 }, (_, index) => ({ applicationId: "weather", deviceId: `node-${index}`, displayName: "", site: "" })));
    sourceQuery(Array.from({ length: 600 }, (_, index) => ({ applicationId: "weather", deviceId: `node-${index + 400}` })), true);
    expect(await listResearchDevices()).toHaveLength(1000);
  });
});
