import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireApiSession: vi.fn(), getDeviceHistory: vi.fn() }));
vi.mock("@/lib/require-session", () => ({
  requireApiSession: mocks.requireApiSession,
  unauthorizedResponse: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/data/device-history", () => ({ getDeviceHistory: mocks.getDeviceHistory }));

import { GET } from "@/app/api/devices/[deviceId]/history/route";

function request(query = "", deviceId = "node-1") {
  return GET(new Request(`http://localhost/api/devices/node-1/history${query}`), { params: Promise.resolve({ deviceId }) });
}

describe("device sensor history API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireApiSession.mockResolvedValue({ user: { id: "user-1" } });
  });

  it("authenticates before loading any session history", async () => {
    mocks.requireApiSession.mockResolvedValue(null);
    expect((await request()).status).toBe(401);
    expect(mocks.getDeviceHistory).not.toHaveBeenCalled();
  });

  it("passes validated session, date, and cursor filters and disables caching", async () => {
    mocks.getDeviceHistory.mockResolvedValue({ sessions: [], points: [], metrics: [] });
    const response = await request("?sessionId=unknown&since=2026-09-01T00:00:00Z&until=2026-09-12T00:00:00Z&beforeId=42");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getDeviceHistory).toHaveBeenCalledWith({
      deviceId: "node-1", sessionId: "unknown", beforeId: 42n,
      since: new Date("2026-09-01T00:00:00Z"), until: new Date("2026-09-12T00:00:00Z"),
    });
  });

  it.each([
    "?sessionId=not-a-session", "?since=invalid", "?beforeId=-1",
    "?beforeId=9223372036854775808", "?limit=100000",
    "?since=2026-09-12T00:00:00Z&until=2026-09-01T00:00:00Z",
  ])("rejects invalid filters: %s", async (query) => {
    expect((await request(query)).status).toBe(400);
    expect(mocks.getDeviceHistory).not.toHaveBeenCalled();
  });

  it("rejects an invalid device and reports query failures without leaking details", async () => {
    expect((await request("", " ")).status).toBe(400);
    mocks.getDeviceHistory.mockRejectedValue(new Error("private database error"));
    const response = await request();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Unable to load sensor history" });
  });
});
