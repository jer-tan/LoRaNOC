import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(), session: vi.fn(), select: vi.fn(), getReadings: vi.fn(), listDevices: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: { api: { verifyApiKey: mocks.verify } } }));
vi.mock("@/lib/require-session", () => ({
  requireApiSession: mocks.session,
  unauthorizedResponse: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/db", () => ({ db: { select: mocks.select } }));
vi.mock("@/lib/data/device-readings", () => ({ getDeviceReadings: mocks.getReadings }));
vi.mock("@/lib/data/telemetry", () => ({ listDevices: mocks.listDevices }));

import { GET as getDevices } from "@/app/api/devices/route";
import { GET as getReadings } from "@/app/api/devices/[deviceId]/readings/route";

describe("device API key access", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const query = { from: vi.fn(), where: vi.fn(), limit: vi.fn().mockResolvedValue([{ banned: false, banExpires: null }]) };
    query.from.mockReturnValue(query);
    query.where.mockReturnValue(query);
    mocks.select.mockReturnValue(query);
  });

  it("allows a scoped key to discover devices and fetch readings without a session", async () => {
    mocks.verify.mockResolvedValue({ valid: true, key: { referenceId: "user-1" } });
    mocks.listDevices.mockResolvedValue([{ deviceId: "node-1" }]);
    mocks.getReadings.mockResolvedValue({ deviceId: "node-1" });
    const headers = { authorization: "Bearer loranoc_key" };
    const list = await getDevices(new Request("http://localhost/api/devices?search=node", { headers }));
    const reading = await getReadings(new Request("http://localhost/api/devices/node-1/readings", { headers }), {
      params: Promise.resolve({ deviceId: "node-1" }),
    });
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ devices: [{ deviceId: "node-1" }] });
    expect(reading.status).toBe(200);
    expect(mocks.listDevices).toHaveBeenCalledWith("node");
    expect(mocks.session).not.toHaveBeenCalled();
    expect(mocks.verify).toHaveBeenCalledTimes(2);
  });

  it("rejects a revoked or incorrectly scoped key before reading device data", async () => {
    mocks.verify.mockResolvedValue({ valid: false, key: null });
    const response = await getReadings(new Request("http://localhost/api/devices/node-1/readings", {
      headers: { authorization: "Bearer revoked" },
    }), { params: Promise.resolve({ deviceId: "node-1" }) });
    expect(response.status).toBe(401);
    expect(mocks.getReadings).not.toHaveBeenCalled();
  });
});
