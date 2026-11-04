import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), list: vi.fn(), detail: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireApiSession: mocks.session }));
vi.mock("@/db", () => ({ db: { execute: vi.fn() } }));
vi.mock("@/lib/data/gateways", async (original) => {
  const actual = await original<typeof import("@/lib/data/gateways")>();
  return { ...actual, listGateways: mocks.list, getGateway: mocks.detail };
});

import { GET as list } from "@/app/api/gateways/route";
import { GET as detail } from "@/app/api/gateways/[gatewayId]/route";

function listRequest(query = "", headers?: HeadersInit) { return list(new Request(`http://localhost/api/gateways${query}`, { headers })); }
function detailRequest(key = "id:roof-gateway", query = "") {
  return detail(new Request(`http://localhost/api/gateways/${encodeURIComponent(key)}${query}`), { params: Promise.resolve({ gatewayId: key }) });
}

describe("gateway API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-03T12:30:00Z"));
    mocks.session.mockResolvedValue({ user: { role: "user" } });
    mocks.list.mockResolvedValue({ items: [], total: 0 });
    mocks.detail.mockResolvedValue({ gatewayId: "roof-gateway" });
  });
  afterEach(() => vi.useRealTimers());

  it("rejects API keys without a session before querying either resource", async () => {
    mocks.session.mockResolvedValue(null);
    const response = await listRequest("?page=bad", { authorization: "Bearer device-api-key" });
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect((await detailRequest()).status).toBe(401);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it("accepts a reader session and disables caching", async () => {
    const response = await listRequest("?page=2&pageSize=10&search=roof");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.list).toHaveBeenCalledWith({ page: 2, pageSize: 10, search: "roof" }, new Date("2026-11-03T12:30:00Z"));
  });

  it("passes the shared snapshot and paginates detail devices without confusing unknown keys", async () => {
    const query = "?asOf=2026-11-03T12%3A00%3A00Z&page=3&pageSize=5";
    expect((await detailRequest("unknown", query)).status).toBe(200);
    expect(mocks.detail).toHaveBeenLastCalledWith(null, new Date("2026-11-03T12:00:00Z"), { page: 3, pageSize: 5 });
    expect((await detailRequest("id:unknown", query)).status).toBe(200);
    expect(mocks.detail).toHaveBeenLastCalledWith("unknown", new Date("2026-11-03T12:00:00Z"), { page: 3, pageSize: 5 });
  });

  it.each(["?page=0", "?pageSize=101", "?page=1.5", "?page=1&page=2", "?unexpected=1", "?__proto__=ignored", "?asOf=bad", "?asOf=2026-11-03T12:30:01Z"])("rejects invalid collection parameters %s", async (query) => {
    expect((await listRequest(query)).status).toBe(400);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("rejects malformed keys and detail filters, and returns a safe missing-gateway error", async () => {
    expect((await detailRequest("id:")).status).toBe(400);
    expect((await detailRequest("roof-gateway")).status).toBe(400);
    expect((await detailRequest("id:roof-gateway", "?search=roof")).status).toBe(400);
    expect(mocks.detail).not.toHaveBeenCalled();
    mocks.detail.mockResolvedValue(null);
    const missing = await detailRequest();
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ type: "/api/problems/gateway-not-found" });
  });
});
