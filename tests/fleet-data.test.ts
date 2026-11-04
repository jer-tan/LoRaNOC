import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ select: vi.fn(), observed: vi.fn() }));
vi.mock("@/db", () => ({ db: { select: mocks.select, selectDistinctOn: mocks.observed } }));
import { listAlerts, listFleet, loadFleetSnapshot } from "@/lib/data/fleet";

describe("fleet union and filtering", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.select.mockReturnValue({ from: () => ({ limit: () => Promise.resolve([
      { id: "registered", applicationId: "uhi", deviceId: "unseen", displayName: "New station", site: "Roof", owner: "", notes: "", expectedIntervalSeconds: 60, allowedMissedIntervals: 5, maintenance: false, createdAt: new Date("2026-11-03T10:00:00Z"), updatedAt: new Date("2026-11-03T10:00:00Z") },
    ]) }) });
    mocks.observed.mockReturnValue({ from: () => ({ where: () => ({ orderBy: () => ({ limit: () => Promise.resolve([
      { applicationId: "uhi", deviceId: "same-name", id: 1n, serverReceivedAt: new Date("2026-11-03T11:59:00Z"), receivedAt: null, totalUplinks: 1, decodedPayload: null, frmPayload: null, fPort: null, rssi: -70, snr: 5, gatewayId: "gw" },
      { applicationId: "other", deviceId: "same-name", id: 2n, serverReceivedAt: new Date("2026-11-03T11:59:00Z"), receivedAt: null, totalUplinks: 2, decodedPayload: null, frmPayload: null, fPort: null, rssi: -80, snr: 3, gatewayId: "gw" },
    ]) }) }) }) });
  });

  it("includes registered never-seen devices and both application identities", async () => {
    const devices = await loadFleetSnapshot(new Date("2026-11-03T12:00:00Z"));
    expect(devices).toHaveLength(3);
    expect(devices.find((device) => device.deviceId === "unseen")).toMatchObject({ state: "never_seen", latestUplinkId: null, totalUplinks: 0 });
    expect(devices.filter((device) => device.deviceId === "same-name").map((device) => device.applicationId).sort()).toEqual(["other", "uhi"]);
  });

  it("computes counts over filtered results before paging", async () => {
    const result = await listFleet({ search: "same-name", status: "", site: "", page: 2, pageSize: 1 }, new Date("2026-11-03T12:00:00Z"));
    expect(result.total).toBe(2);
    expect(result.items).toHaveLength(1);
    expect(result.counts.reporting).toBe(2);
  });

  it("finds overdue never-seen nodes with site filtering", async () => {
    const result = await listAlerts({ search: "", site: "Roof", type: "", page: 1, pageSize: 25 }, new Date("2026-11-03T12:00:00Z"));
    expect(result.total).toBe(1);
    expect(result.counts).toEqual({ overdue: 1, sensor: 0 });
    expect(result.items[0]).toMatchObject({ deviceId: "unseen", site: "Roof", type: "overdue" });
  });

  it("rejects a fleet larger than the snapshot limit instead of silently dropping nodes", async () => {
    mocks.observed.mockReturnValue({ from: () => ({ where: () => ({ orderBy: () => ({ limit: () => Promise.resolve(Array.from({ length: 1001 }, (_, i) => ({ deviceId: `node-${i}` }))) }) }) }) });
    await expect(loadFleetSnapshot(new Date("2026-11-03T12:00:00Z"))).rejects.toMatchObject({ status: 422, code: "fleet-too-large" });
  });
});
