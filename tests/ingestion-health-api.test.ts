import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), health: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireApiSession: mocks.session }));
vi.mock("@/lib/data/ingestion-health", () => ({ getIngestionHealth: mocks.health }));

import { GET } from "@/app/api/ingestion-health/route";

const request = () => new Request("http://localhost/api/ingestion-health");

describe("ingestion health API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([new Headers(), new Headers({ authorization: "Bearer machine-key" })])("rejects requests without a browser session before querying health", async (headers) => {
    mocks.session.mockResolvedValue(null);
    const response = await GET(new Request("http://localhost/api/ingestion-health", { headers }));
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.health).not.toHaveBeenCalled();
  });

  it("serves an uncached diagnostic snapshot to a signed-in reader", async () => {
    mocks.session.mockResolvedValue({ user: { id: "reader", role: "user" } });
    mocks.health.mockResolvedValue({ asOf: "2026-11-03T12:30:00Z", database: { ready: false }, totals: null });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({ database: { ready: false }, totals: null });
  });

  it("returns a safe problem response for unexpected failures", async () => {
    mocks.session.mockResolvedValue({ user: { id: "reader", role: "user" } });
    mocks.health.mockRejectedValue(new Error("private-db-connection-key"));
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.text()).not.toContain("private-db-connection-key");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private-db-connection-key");
  });
});
