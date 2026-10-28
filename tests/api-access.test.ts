import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as null | { user: { id: string } } }));
const data = vi.hoisted(() => ({
  listUplinks: vi.fn(),
  exportUplinks: vi.fn(),
  getUplinkDetail: vi.fn(),
  listDevices: vi.fn(),
  getDeviceDetail: vi.fn(),
  getStats: vi.fn(),
}));

vi.mock("@/lib/require-session", () => ({
  requireApiSession: vi.fn(async () => state.session),
  unauthorizedResponse: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/device-api-auth", () => ({ requireDeviceRead: vi.fn(async () => Boolean(state.session)) }));
vi.mock("@/lib/data/telemetry", () => data);

import { GET as getDevices } from "@/app/api/devices/route";
import { GET as getDevice } from "@/app/api/devices/[deviceId]/route";
import { GET as getStats } from "@/app/api/stats/route";
import { GET as getUplinks } from "@/app/api/uplinks/route";
import { GET as getUplink } from "@/app/api/uplinks/[id]/route";
import { GET as getUplinkExport } from "@/app/api/uplink-exports/route";

describe("telemetry API access policy", () => {
  beforeEach(() => {
    state.session = null;
    vi.clearAllMocks();
  });

  it("returns 401 for every unauthenticated telemetry endpoint", async () => {
    const responses = await Promise.all([
      getUplinks(new Request("http://localhost/api/uplinks")),
      getUplinkExport(new Request("http://localhost/api/uplink-exports?mode=count&count=100")),
      getUplink(new Request("http://localhost/api/uplinks/123"), { params: Promise.resolve({ id: "123" }) }),
      getDevices(new Request("http://localhost/api/devices")),
      getDevice(new Request("http://localhost/api/devices/node-1"), { params: Promise.resolve({ deviceId: "node-1" }) }),
      getStats(new Request("http://localhost/api/stats")),
    ]);
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401, 401]);
    expect(data.listUplinks).not.toHaveBeenCalled();
    expect(data.exportUplinks).not.toHaveBeenCalled();
    expect(data.getUplinkDetail).not.toHaveBeenCalled();
  });

  it("allows an authenticated user to list uplinks and inspect protected raw data", async () => {
    state.session = { user: { id: "user-1" } };
    data.listUplinks.mockResolvedValue({ items: [], hasMore: false, nextAfterId: null, nextBeforeId: null });
    data.getUplinkDetail.mockResolvedValue({ id: "123", rawPayload: { private: "ttn" } });

    const listResponse = await getUplinks(new Request("http://localhost/api/uplinks"));
    const detailResponse = await getUplink(new Request("http://localhost/api/uplinks/123"), { params: Promise.resolve({ id: "123" }) });

    expect(listResponse.status).toBe(200);
    expect(detailResponse.status).toBe(200);
    expect(await detailResponse.json()).toMatchObject({ rawPayload: { private: "ttn" } });
  });

  it("downloads an authenticated, bounded JSON array export", async () => {
    state.session = { user: { id: "user-1" } };
    data.exportUplinks.mockResolvedValue({
      items: [{ id: "1", deviceId: "node-1", decodedPayload: { temperature: 31.4 } }],
      limitExceeded: false,
    });

    const response = await getUplinkExport(new Request("http://localhost/api/uplink-exports?mode=count&count=250&deviceId=node-1"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(response.headers.get("x-export-record-count")).toBe("1");
    expect(await response.json()).toEqual([{ id: "1", deviceId: "node-1", decodedPayload: { temperature: 31.4 } }]);
    expect(data.exportUplinks).toHaveBeenCalledWith({
      deviceId: "node-1",
      search: undefined,
      since: undefined,
      maxRows: 250,
      rejectOverflow: false,
    });
  });

  it("rejects mixed scopes and duration exports that exceed the safe row limit", async () => {
    state.session = { user: { id: "user-1" } };

    const invalid = await getUplinkExport(new Request("http://localhost/api/uplink-exports?mode=duration&durationHours=24&count=10"));
    expect(invalid.status).toBe(400);
    expect(invalid.headers.get("content-type")).toContain("application/problem+json");
    expect(data.exportUplinks).not.toHaveBeenCalled();

    data.exportUplinks.mockResolvedValueOnce({ items: [], limitExceeded: true });
    const tooLarge = await getUplinkExport(new Request("http://localhost/api/uplink-exports?mode=duration&durationHours=168"));
    expect(tooLarge.status).toBe(422);
    expect(await tooLarge.json()).toMatchObject({ type: "/api/problems/export-too-large" });
  });
});
