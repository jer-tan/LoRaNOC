import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireApiSession: mocks.session }));
import { operationsRoute, noStoreJson, OperationsError } from "@/lib/operations-http";

describe("operational API access", () => {
  beforeEach(() => vi.resetAllMocks());
  it("rejects an API key without a session before reading data", async () => {
    mocks.session.mockResolvedValue(null);
    const response = await operationsRoute(new Request("http://localhost/api/fleet", { headers: { authorization: "Bearer key" } }), async () => { throw new Error("must not run"); });
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
  });
  it("requires an administrator and same-origin browser request for mutations", async () => {
    const request = new Request("http://localhost/api/fleet", { method: "POST", headers: { origin: "https://another.example" } });
    mocks.session.mockResolvedValue({ user: { role: "user" } });
    expect((await operationsRoute(request, async () => noStoreJson({}), true)).status).toBe(403);
    mocks.session.mockResolvedValue({ user: { role: "admin" } });
    expect((await operationsRoute(request, async () => noStoreJson({}), true)).status).toBe(403);
    const same = new Request("http://localhost/api/fleet", { method: "POST", headers: { origin: "http://localhost" } });
    expect((await operationsRoute(same, async () => noStoreJson({ success: true }), true)).status).toBe(200);
  });
  it("returns safe errors and preserves actionable bounded-query errors", async () => {
    mocks.session.mockResolvedValue({ user: { role: "user" } });
    const request = new Request("http://localhost/api/research");
    const rejected = await operationsRoute(request, async () => { throw new OperationsError(422, "research-too-large", "Choose a shorter range."); });
    expect(rejected.status).toBe(422);
    expect(await rejected.json()).toMatchObject({ detail: "Choose a shorter range." });
    const failed = await operationsRoute(request, async () => { throw new Error("private credentials"); });
    expect(failed.status).toBe(500);
    expect(JSON.stringify(await failed.json())).not.toContain("private credentials");
    expect(failed.headers.get("cache-control")).toContain("no-store");
  });
});
