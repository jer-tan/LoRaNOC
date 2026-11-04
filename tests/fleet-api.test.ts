import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), list: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireApiSession: mocks.session }));
vi.mock("@/lib/data/fleet", () => ({ listFleet: mocks.list, saveInventory: mocks.save }));
import { GET, POST } from "@/app/api/fleet/route";

describe("fleet API contract", () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.list.mockResolvedValue({ items: [] }); mocks.save.mockResolvedValue({ id: "registered" }); });
  const post = (body: unknown, origin = "http://localhost") => new Request("http://localhost/api/fleet", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });

  it("requires a browser session even when a device API key is supplied", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await GET(new Request("http://localhost/api/fleet", { headers: { authorization: "Bearer device-key" } }))).status).toBe(401);
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("only lets a same-origin administrator register a validated device", async () => {
    mocks.session.mockResolvedValue({ user: { role: "user" } });
    expect((await POST(post({ deviceId: "node-1" }))).status).toBe(403);
    mocks.session.mockResolvedValue({ user: { role: "admin" } });
    expect((await POST(post({ deviceId: "node-1" }, "https://another.example"))).status).toBe(403);
    expect((await POST(post({ deviceId: "node-1", expectedIntervalSeconds: 0 }))).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
    expect((await POST(post({ deviceId: "node-1", applicationId: "uhi", expectedIntervalSeconds: 900 }))).status).toBe(201);
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ deviceId: "node-1", applicationId: "uhi", expectedIntervalSeconds: 900 }));
  });
  it("rejects unsupported and repeated filters before loading a fleet", async () => {
    mocks.session.mockResolvedValue({ user: { role: "user" } });
    for (const query of ["?__proto__=ignored", "?page=1&page=2", "?unexpected=1"]) {
      expect((await GET(new Request(`http://localhost/api/fleet${query}`))).status).toBe(400);
    }
    expect(mocks.list).not.toHaveBeenCalled();
  });
});
