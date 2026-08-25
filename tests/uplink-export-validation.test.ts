import { describe, expect, it } from "vitest";

import { uplinkExportQuerySchema } from "@/lib/ttn/validation";

describe("uplink export query validation", () => {
  it("accepts duration and record-count scopes", () => {
    expect(uplinkExportQuerySchema.parse({ mode: "duration", durationHours: "24" })).toEqual({
      mode: "duration",
      durationHours: 24,
    });
    expect(uplinkExportQuerySchema.parse({ mode: "count", count: "1000", deviceId: "node-1" })).toEqual({
      mode: "count",
      count: 1_000,
      deviceId: "node-1",
    });
  });

  it("rejects mixed, unbounded, and oversized scopes", () => {
    expect(uplinkExportQuerySchema.safeParse({ mode: "duration", durationHours: "24", count: "10" }).success).toBe(false);
    expect(uplinkExportQuerySchema.safeParse({ mode: "count" }).success).toBe(false);
    expect(uplinkExportQuerySchema.safeParse({ mode: "count", count: "10001" }).success).toBe(false);
    expect(uplinkExportQuerySchema.safeParse({ mode: "duration", durationHours: "2161" }).success).toBe(false);
  });
});
