import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireApiSession: vi.fn(), verifyApiKey: vi.fn(), select: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireApiSession: mocks.requireApiSession }));
vi.mock("@/lib/auth", () => ({ auth: { api: { verifyApiKey: mocks.verifyApiKey } } }));
vi.mock("@/db", () => ({ db: { select: mocks.select } }));

import { requireDeviceRead } from "@/lib/device-api-auth";

function request(authorization?: string) {
  return new Request("http://localhost/api/devices/node-1/readings", {
    headers: authorization ? { authorization } : undefined,
  });
}

function owner(rows: unknown[]) {
  const query = { from: vi.fn(), where: vi.fn(), limit: vi.fn().mockResolvedValue(rows) };
  query.from.mockReturnValue(query);
  query.where.mockReturnValue(query);
  mocks.select.mockReturnValueOnce(query);
}

describe("device API authentication", () => {
  beforeEach(() => vi.resetAllMocks());

  it("accepts a signed-in user when no authorization header is supplied", async () => {
    mocks.requireApiSession.mockResolvedValueOnce({ user: { id: "user-1" } }).mockResolvedValueOnce(null);
    expect(await requireDeviceRead(request())).toBe(true);
    expect(await requireDeviceRead(request())).toBe(false);
    expect(mocks.verifyApiKey).not.toHaveBeenCalled();
  });

  it("verifies the device-read permission and checks that the owning account is active", async () => {
    mocks.verifyApiKey.mockResolvedValue({ valid: true, key: { referenceId: "user-1" } });
    owner([{ banned: false, banExpires: null }]);
    expect(await requireDeviceRead(request("Bearer loranoc_example"))).toBe(true);
    expect(mocks.verifyApiKey).toHaveBeenCalledWith({ body: { key: "loranoc_example", permissions: { device: ["read"] } } });
    expect(mocks.requireApiSession).not.toHaveBeenCalled();
  });

  it("does not fall back to a session for malformed or invalid keys", async () => {
    mocks.requireApiSession.mockResolvedValue({ user: { id: "user-1" } });
    expect(await requireDeviceRead(request("Basic abc"))).toBe(false);
    mocks.verifyApiKey.mockResolvedValue({ valid: false, key: null });
    expect(await requireDeviceRead(request("Bearer invalid"))).toBe(false);
    expect(mocks.requireApiSession).not.toHaveBeenCalled();
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("rejects keys belonging to deleted or actively banned accounts", async () => {
    mocks.verifyApiKey.mockResolvedValue({ valid: true, key: { referenceId: "user-1" } });
    owner([]);
    expect(await requireDeviceRead(request("Bearer deleted"))).toBe(false);
    owner([{ banned: true, banExpires: null }]);
    expect(await requireDeviceRead(request("Bearer banned"))).toBe(false);
    owner([{ banned: true, banExpires: new Date(Date.now() + 60_000) }]);
    expect(await requireDeviceRead(request("Bearer temporary-ban"))).toBe(false);
    owner([{ banned: true, banExpires: new Date(Date.now() - 1000) }]);
    expect(await requireDeviceRead(request("Bearer expired-ban"))).toBe(true);
  });
});
