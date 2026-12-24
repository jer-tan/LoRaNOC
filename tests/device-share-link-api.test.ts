import { createHash } from "node:crypto";
import type { NeonQueryFunction } from "@neondatabase/serverless";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), session: vi.fn() }));
vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/neon-http");
  const client = { query: mocks.query } as unknown as NeonQueryFunction<false, false>;
  return { db: drizzle({ client }) };
});
vi.mock("@/lib/require-session", () => ({ requireApiSession: mocks.session }));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ BETTER_AUTH_URL: "https://monitor.example" }) }));

import { DELETE, GET, POST } from "@/app/api/devices/[deviceId]/share-link/route";
import { GET as readSharedDevice } from "@/app/api/shared/devices/[token]/route";
import { sampleWeatherStationUplinkMessage } from "./fixtures/ttn";

const origin = "https://monitor.example";
const device = { params: Promise.resolve({ deviceId: "shared-node" }) };
const token = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFG";

function manage(method: string, query = "applicationId=roof-app", callerOrigin = origin) {
  return new Request(`${origin}/api/devices/shared-node/share-link?${query}`, { method, headers: { origin: callerOrigin } });
}

function read(value = token) {
  const request = new Request(`${origin}/api/shared/devices/${value}?applicationId=other-app`);
  return readSharedDevice(request, { params: Promise.resolve({ token: value }) });
}

describe("device JSON share links", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ user: { id: "owner-1", role: "user" } });
  });

  it("requires a session to manage links and same-origin requests for mutations", async () => {
    mocks.session.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    expect((await GET(manage("GET"), device)).status).toBe(401);
    expect((await POST(manage("POST"), device)).status).toBe(401);
    expect((await DELETE(manage("DELETE"), device)).status).toBe(401);
    expect((await POST(manage("POST", "applicationId=roof-app", "https://another.example"), device)).status).toBe(403);
    expect((await DELETE(manage("DELETE", "applicationId=roof-app", "https://another.example"), device)).status).toBe(403);
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it("requires an explicit application and an existing uplink when generating a link", async () => {
    expect((await POST(manage("POST", ""), device)).status).toBe(400);
    expect((await POST(manage("POST", "applicationId=roof-app&applicationId=plaza-app"), device)).status).toBe(400);
    expect(mocks.query).not.toHaveBeenCalled();

    mocks.query.mockResolvedValueOnce({ rows: [] });
    expect((await POST(manage("POST", "applicationId="), device)).status).toBe(404);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.query.mock.calls[0][0]).toContain('"ttn_uplinks"."application_id" is null');
    expect(mocks.query.mock.calls[0][1]).toContain("shared-node");
  });

  it("issues a new unique URL and scopes storage, status, and revocation to the owner and identity", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [["1"]] }).mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [["1"]] }).mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [["shared-node"]] }).mockResolvedValueOnce({ rows: [] });

    const response = await POST(manage("POST"), device);
    const first = await response.json();
    const replacement = await (await POST(manage("POST"), device)).json();
    expect(response.status).toBe(201);
    expect(response.headers.get("location")).toBe(first.url);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(first.url).toMatch(/^https:\/\/monitor\.example\/api\/shared\/devices\/[A-Za-z0-9_-]{43}$/);
    expect(first.url).not.toBe(replacement.url);

    const firstToken = first.url.split("/").at(-1);
    const digest = createHash("sha256").update(firstToken).digest("hex");
    const [insertSql, insertParams] = mocks.query.mock.calls[1];
    expect(insertSql).toContain('on conflict ("owner_id","application_id","device_id") do update');
    expect(insertParams).toEqual([digest, "owner-1", "roof-app", "shared-node", digest]);

    expect(await (await GET(manage("GET"), device)).json()).toEqual({ active: true });
    expect(await (await DELETE(manage("DELETE"), device)).json()).toEqual({ active: false });
    for (const [sql, params] of mocks.query.mock.calls.slice(-2)) {
      expect(sql).toContain('"device_share_links"."owner_id" =');
      expect(params.slice(0, 3)).toEqual(["owner-1", "roof-app", "shared-node"]);
    }
  });

  it("returns the selected node's current decoded reading without an account session", async () => {
    mocks.session.mockResolvedValue(null);
    const receivedAt = new Date(Date.now() - 1000).toISOString();
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('from "device_share_links"')) return { rows: [["shared-node", "roof-app"]] };
      if (sql.includes('from "device_inventory"')) return { rows: [[120, 5, false]] };
      return { rows: [["42", "roof-app", null, receivedAt, "1", 10, "roof-gateway", -80, 5, null, sampleWeatherStationUplinkMessage().frm_payload]] };
    });

    const response = await read();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    const result = await response.json();
    expect(result).toMatchObject({
      deviceId: "shared-node",
      applicationId: "roof-app",
      status: { state: "online", onlineWindowSeconds: 600, lastReceivedAt: receivedAt },
      latest: { id: "42", receivedAt, decodedPayload: { sht45: { temperature_c: 22.75 } } },
    });
    expect(result).not.toHaveProperty("history");
    expect(result.latest).not.toHaveProperty("frmPayload");
    expect(mocks.session).not.toHaveBeenCalled();

    const [shareSql, shareParams] = mocks.query.mock.calls[0];
    expect(shareSql).toContain('"device_share_links"."token_hash" =');
    expect(shareParams[0]).toBe(createHash("sha256").update(token).digest("hex"));
    const [readingSql, readingParams] = mocks.query.mock.calls.find(([sql]) => sql.includes('from "ttn_uplinks"'))!;
    expect(readingSql).toContain('order by "ttn_uplinks"."server_received_at" desc, "ttn_uplinks"."id" desc');
    expect(readingParams).toEqual(["shared-node", "roof-app", result.asOf, 1]);
  });

  it("returns a safe 404 for malformed or unavailable tokens", async () => {
    const invalid = await read("invalid");
    expect(invalid.status).toBe(404);
    expect(mocks.query).not.toHaveBeenCalled();

    mocks.query.mockResolvedValueOnce({ rows: [] });
    const unavailable = await read();
    expect(unavailable.status).toBe(404);
    const body = await unavailable.text();
    expect(body).toContain("share-link-not-found");
    expect(body).not.toContain(token);
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });
});
