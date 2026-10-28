import { afterEach, describe, expect, it, vi } from "vitest";

import { buildDeviceReadingsPath, fetchDeviceReadings, type DeviceReadingsRequest } from "@/lib/device-readings-request";

const empty: DeviceReadingsRequest = { deviceId: "", at: "", since: "", until: "", beforeId: "", limit: "" };

describe("device readings request builder", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("shows a placeholder when no device is entered", () => {
    expect(buildDeviceReadingsPath(empty)).toBe("/api/devices/{deviceId}/readings");
  });

  it("encodes a device ID and all filters without changing their values", () => {
    const path = buildDeviceReadingsPath({
      deviceId: " node 1/field!'$ ", at: "2026-09-12T20:00:00+08:00",
      since: "2026-09-01T00:00:00Z", until: "2026-09-12T12:00:00Z", beforeId: "9223372036854775807", limit: "50",
    });
    expect(path).toContain("/api/devices/node%201%2Ffield%21%27%24/readings?");
    const url = new URL(path, "https://monitor.example");
    expect(url.searchParams.get("at")).toBe("2026-09-12T20:00:00+08:00");
    expect(url.searchParams.get("since")).toBe("2026-09-01T00:00:00Z");
    expect(url.searchParams.get("until")).toBe("2026-09-12T12:00:00Z");
    expect(url.searchParams.get("beforeId")).toBe("9223372036854775807");
    expect(url.searchParams.get("limit")).toBe("50");
    expect(path).not.toContain("$");
  });

  it("omits empty filters", () => {
    expect(buildDeviceReadingsPath({ ...empty, deviceId: "node-1", limit: "10" })).toBe("/api/devices/node-1/readings?limit=10");
  });

  it("sends the request with the current session and displays the JSON response", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: { state: "online" } }), { status: 200 }));
    vi.stubGlobal("fetch", mockFetch);
    const controller = new AbortController();
    const result = await fetchDeviceReadings("/api/devices/node-1/readings?limit=10", controller.signal);
    expect(mockFetch).toHaveBeenCalledWith("/api/devices/node-1/readings?limit=10", {
      cache: "no-store", credentials: "same-origin", signal: controller.signal,
    });
    expect(result).toEqual({
      status: 200, ok: true, path: "/api/devices/node-1/readings?limit=10",
      body: '{\n  "status": {\n    "state": "online"\n  }\n}',
    });
  });

  it("preserves unsuccessful and non-JSON responses for inspection", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Session expired", { status: 401 })));
    await expect(fetchDeviceReadings("/api/devices/node-1/readings", new AbortController().signal))
      .resolves.toMatchObject({ status: 401, ok: false, body: "Session expired" });
  });
});
