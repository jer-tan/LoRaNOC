import { describe, expect, it } from "vitest";

import { DEVICE_ONLINE_WINDOW_MS, isDeviceOnline } from "@/lib/device-status";

describe("device online status", () => {
  const now = new Date("2026-08-15T12:00:00.000Z").getTime();

  it("stays online until the five-minute activity window expires", () => {
    const recent = new Date(now - DEVICE_ONLINE_WINDOW_MS + 1).toISOString();
    expect(isDeviceOnline(recent, now)).toBe(true);
  });

  it("turns offline at five minutes without a received request", () => {
    const expired = new Date(now - DEVICE_ONLINE_WINDOW_MS).toISOString();
    expect(isDeviceOnline(expired, now)).toBe(false);
  });

  it("treats missing or invalid request timestamps as offline", () => {
    expect(isDeviceOnline(null, now)).toBe(false);
    expect(isDeviceOnline("not-a-date", now)).toBe(false);
  });

  it("tolerates minor client and server clock skew", () => {
    const slightlyFuture = new Date(now + 1_000).toISOString();
    expect(isDeviceOnline(slightlyFuture, now)).toBe(true);
  });
});
