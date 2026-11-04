import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireDeviceRead: vi.fn(), getDeviceReadings: vi.fn() }));
vi.mock("@/lib/device-api-auth", () => ({ requireDeviceRead: mocks.requireDeviceRead }));
vi.mock("@/lib/data/device-readings", () => ({ getDeviceReadings: mocks.getDeviceReadings }));

import { GET } from "@/app/api/devices/[deviceId]/readings/route";
import { OperationsError } from "@/lib/operations-error";

function request(query = "", deviceId = "node-1") {
  return GET(new Request(`http://localhost/api/devices/node-1/readings${query}`), {
    params: Promise.resolve({ deviceId }),
  });
}

describe("device readings API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-12T12:00:00.000Z"));
    mocks.requireDeviceRead.mockResolvedValue(true);
  });
  afterEach(() => vi.useRealTimers());

  it("requires a session before looking up device data", async () => {
    mocks.requireDeviceRead.mockResolvedValue(false);
    const response = await request("?limit=invalid");
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getDeviceReadings).not.toHaveBeenCalled();
  });

  it("returns the latest snapshot using a bounded default page", async () => {
    const result = { deviceId: "node-1", status: { state: "online" }, latest: { decodedPayload: { temperature: 21 } }, history: { items: [] } };
    mocks.getDeviceReadings.mockResolvedValue(result);
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual(result);
    expect(mocks.getDeviceReadings).toHaveBeenCalledWith({
      deviceId: "node-1", asOf: new Date("2026-09-12T12:00:00Z"), limit: 50,
    });
  });

  it("carries explicit application scope and explains an ambiguous device ID", async () => {
    mocks.getDeviceReadings.mockResolvedValueOnce({});
    expect((await request("?applicationId=other")).status).toBe(200);
    expect(mocks.getDeviceReadings).toHaveBeenCalledWith(expect.objectContaining({ applicationId: "other" }));
    mocks.getDeviceReadings.mockRejectedValueOnce(new OperationsError(409, "ambiguous-device", "Choose an application."));
    const response = await request();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ type: "/api/problems/ambiguous-device" });
  });

  it("passes a historical snapshot, inclusive date filters and cursor", async () => {
    mocks.getDeviceReadings.mockResolvedValue({});
    const response = await request("?at=2026-09-12T19%3A00%3A00%2B08%3A00&since=2026-09-01T00%3A00%3A00Z&until=2026-09-11T00%3A00%3A00Z&beforeId=42&limit=2");
    expect(response.status).toBe(200);
    expect(mocks.getDeviceReadings).toHaveBeenCalledWith({
      deviceId: "node-1", asOf: new Date("2026-09-12T11:00:00Z"),
      since: new Date("2026-09-01T00:00:00Z"), until: new Date("2026-09-11T00:00:00Z"),
      beforeId: 42n, limit: 2,
    });
  });

  it.each([
    "?at=2026-09-12T12:00:01Z", "?at=invalid", "?since=2026-09-12T00:00:00",
    "?since=2026-09-12T00:00:00Z&until=2026-09-01T00:00:00Z",
    "?beforeId=0", "?beforeId=9223372036854775808", "?beforeId=-1",
    "?limit=0", "?limit=101", "?limit=1.5", "?limit=1&limit=2", "?other=value",
  ])("rejects invalid parameters: %s", async (query) => {
    const response = await request(query);
    expect(response.status).toBe(400);
    expect(mocks.getDeviceReadings).not.toHaveBeenCalled();
  });

  it("returns actionable errors for invalid IDs, missing devices and query failures", async () => {
    expect((await request("", " ")).status).toBe(400);
    mocks.getDeviceReadings.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("private database error"));
    const missing = await request();
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ type: "/api/problems/device-not-found" });
    const failed = await request();
    expect(failed.status).toBe(500);
    expect(JSON.stringify(await failed.json())).not.toContain("private database error");
  });

  it("returns a structured server error when authentication lookup fails", async () => {
    mocks.requireDeviceRead.mockRejectedValue(new Error("database details"));
    const response = await request();
    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(JSON.stringify(await response.json())).not.toContain("database details");
  });
});
