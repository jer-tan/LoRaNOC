import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireApiSession: vi.fn() }));
vi.mock("@/lib/require-session", () => ({
  requireApiSession: mocks.requireApiSession,
  unauthorizedResponse: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
}));

import { GET } from "@/app/api/openapi/device-readings/route";

describe("OpenAPI contract download", () => {
  beforeEach(() => vi.resetAllMocks());

  it("requires a session", async () => {
    mocks.requireApiSession.mockResolvedValue(null);
    expect((await GET(new Request("http://localhost/api/openapi/device-readings"))).status).toBe(401);
  });

  it("returns the actual documented contract for an authenticated user", async () => {
    mocks.requireApiSession.mockResolvedValue({ user: { id: "user-1" } });
    const response = await GET(new Request("http://localhost/api/openapi/device-readings"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/yaml");
    expect(response.headers.get("content-disposition")).toContain("device-readings.openapi.yml");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).toBe(await readFile(path.join(process.cwd(), "docs/device-readings.openapi.yml"), "utf8"));
  });
});
