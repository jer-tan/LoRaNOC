import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ distinct: vi.fn(), select: vi.fn() }));
vi.mock("@/db", () => ({ db: { selectDistinct: mocks.distinct, select: mocks.select } }));
import { getActivityPolicy, identityFilter, resolveDeviceIdentity } from "@/lib/device-identity";

describe("application-scoped device identity", () => {
  beforeEach(() => vi.resetAllMocks());
  function identities(rows: unknown[]) {
    mocks.distinct.mockReturnValue({ from: () => ({ where: () => ({ limit: async () => rows }) }) });
  }
  it("resolves a unique legacy device without combining multiple applications", async () => {
    identities([{ applicationId: "one" }]);
    expect(await resolveDeviceIdentity("node-1")).toEqual({ deviceId: "node-1", applicationId: "one" });
    identities([{ applicationId: "one" }, { applicationId: "two" }]);
    await expect(resolveDeviceIdentity("node-1")).rejects.toMatchObject({ status: 409, code: "ambiguous-device" });
  });
  it("treats explicit empty scope as the unspecified application", async () => {
    const identity = await resolveDeviceIdentity("node-1", "");
    expect(identity).toEqual({ applicationId: null, deviceId: "node-1" });
    const query = new PgDialect().sqlToQuery(identityFilter(identity)!);
    expect(query.sql).toContain('"application_id" is null');
    expect(query.params).toEqual(["node-1"]);
  });
  it("uses the registered cadence and safely defaults an unconfigured node", async () => {
    mocks.select.mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [{ expectedIntervalSeconds: 900, allowedMissedIntervals: 2, maintenance: true }] }) }) });
    expect(await getActivityPolicy({ applicationId: "one", deviceId: "node-1" })).toEqual({ onlineWindowSeconds: 1800, maintenance: true });
    mocks.select.mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [] }) }) });
    expect(await getActivityPolicy({ applicationId: "one", deviceId: "node-1" })).toEqual({ onlineWindowSeconds: 300, maintenance: false });
  });
});
