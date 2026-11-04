import { describe, expect, it } from "vitest";

import { deriveAlerts, deriveFleetDevice, deviceKey } from "@/lib/fleet";
import { inventoryInputSchema } from "@/lib/operations-validation";

const now = new Date("2026-11-03T12:00:00Z");
const inventory = {
  id: "inventory-1", displayName: "Roof station", site: "Roof", owner: "Field team", notes: "",
  expectedIntervalSeconds: 900, allowedMissedIntervals: 2, maintenance: false,
  registeredAt: "2026-11-03T10:00:00Z", updatedAt: "2026-11-03T10:00:00Z",
};
const observation = {
  applicationId: "uhi", deviceId: "node-1", inventory,
  lastReceivedAt: "2026-11-03T11:30:01Z", lastSeen: "2026-11-03T11:30:01Z",
  totalUplinks: 7, latestUplinkId: "42", latestDecodedPayload: {},
  lastRssi: -80, lastSnr: 5, gatewayId: "gateway-1",
};

describe("field device status and alerts", () => {
  it("keeps same-named devices in different applications distinct", () => {
    expect(deviceKey({ applicationId: "one", deviceId: "node-1" })).not.toBe(deviceKey({ applicationId: "two", deviceId: "node-1" }));
    expect(deviceKey({ applicationId: null, deviceId: "node-1" })).toBe(deviceKey({ applicationId: "", deviceId: "node-1" }));
  });

  it("uses the configured reporting interval and treats the exact deadline as overdue", () => {
    expect(deriveFleetDevice(observation, now).state).toBe("reporting");
    const due = deriveFleetDevice({ ...observation, lastReceivedAt: "2026-11-03T11:30:00Z" }, now);
    expect(due.state).toBe("overdue");
    expect(due.onlineWindowSeconds).toBe(1800);
    expect(due.overdueAt).toBe("2026-11-03T12:00:00.000Z");
  });

  it("keeps discovered nodes on the existing five-minute fallback", () => {
    expect(deriveFleetDevice({ ...observation, inventory: null }, now).onlineWindowSeconds).toBe(300);
  });

  it("waits for a never-seen node's first reporting window before alerting", () => {
    const unseen = { ...observation, lastReceivedAt: null, lastSeen: null, totalUplinks: 0, latestUplinkId: null };
    const waiting = deriveFleetDevice({ ...unseen, inventory: { ...inventory, registeredAt: "2026-11-03T11:45:00Z" } }, now);
    expect(waiting.state).toBe("never_seen");
    expect(deriveAlerts([waiting])).toHaveLength(0);
    expect(deriveAlerts([deriveFleetDevice(unseen, now)]).map((alert) => alert.type)).toEqual(["overdue"]);
  });

  it("suppresses both overdue and invalid-sensor alerts during maintenance", () => {
    const device = deriveFleetDevice({ ...observation, latestDecodedPayload: { valid: { sht45: false } }, inventory: { ...inventory, maintenance: true } }, now);
    expect(device.state).toBe("maintenance");
    expect(deriveAlerts([device])).toHaveLength(0);
  });

  it("reports explicit invalidity with uplink evidence without inventing faults for missing data", () => {
    const device = deriveFleetDevice({ ...observation, latestDecodedPayload: { valid: { sht45: false }, bme280: { temperature_c: 0 } } }, now);
    const alerts = deriveAlerts([device]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: "sensor", uplinkId: "42", deviceId: "node-1", applicationId: "uhi" });
    expect(alerts[0].detail).toContain("SHT45");
    expect(deriveAlerts([deriveFleetDevice({ ...observation, latestDecodedPayload: null }, now)])).toHaveLength(0);
  });
});

describe("inventory validation", () => {
  it("supports pre-registration and validates cadence instead of accepting unsafe windows", () => {
    expect(inventoryInputSchema.parse({ deviceId: "node-1" })).toMatchObject({ applicationId: "", expectedIntervalSeconds: 60, allowedMissedIntervals: 5 });
    for (const input of [
      { deviceId: "node-1", expectedIntervalSeconds: 0 },
      { deviceId: "node-1", allowedMissedIntervals: 21 },
      { deviceId: "node-1", maintenance: "true" },
      { deviceId: "node-1", notes: "x".repeat(2001) },
      { deviceId: "node-1", unexpected: true },
    ]) expect(inventoryInputSchema.safeParse(input).success).toBe(false);
  });
});
