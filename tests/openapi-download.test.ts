import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireApiSession: vi.fn() }));
vi.mock("@/lib/require-session", () => ({
  requireApiSession: mocks.requireApiSession,
  unauthorizedResponse: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
}));

import { GET } from "@/app/api/openapi/device-readings/route";
import { GET as getOperationsContract } from "@/app/api/openapi/field-operations/route";

describe.each([
  { name: "device-readings", get: GET },
  { name: "field-operations", get: getOperationsContract },
])("$name OpenAPI contract download", ({ name, get }) => {
  beforeEach(() => vi.resetAllMocks());

  it("requires a session", async () => {
    mocks.requireApiSession.mockResolvedValue(null);
    expect((await get(new Request(`http://localhost/api/openapi/${name}`, { headers: { authorization: "Bearer device-api-key" } }))).status).toBe(401);
  });

  it("returns the actual documented contract for an authenticated user", async () => {
    mocks.requireApiSession.mockResolvedValue({ user: { id: "user-1" } });
    const response = await get(new Request(`http://localhost/api/openapi/${name}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/yaml");
    expect(response.headers.get("content-disposition")).toContain(`${name}.openapi.yml`);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).toBe(await readFile(path.join(process.cwd(), `docs/${name}.openapi.yml`), "utf8"));
  });
});
