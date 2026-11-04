import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireApiSession: vi.fn(), getResearch: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireApiSession: mocks.requireApiSession }));
vi.mock("@/lib/data/research", () => ({ getResearch: mocks.getResearch }));

import { GET } from "@/app/api/research/route";
import { GET as EXPORT } from "@/app/api/research/export/route";
import { analyzeResearch, ResearchError, type ResearchSelection } from "@/lib/research";

const selection: ResearchSelection = {
  devices: [{ applicationId: null, deviceId: "node-1" }], metric: "temperature",
  since: "2026-11-01T00:00:00.000Z", until: "2026-11-02T00:00:00.000Z",
};
function url() {
  return new URL(`http://localhost/api/research?${new URLSearchParams({ device: '["","node-1"]', metric: "temperature", since: selection.since, until: selection.until })}`);
}

describe("research session APIs", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireApiSession.mockResolvedValue({ user: { id: "user-1", role: "user" } });
    mocks.getResearch.mockResolvedValue(analyzeResearch(selection, [], []));
  });

  it.each([GET, EXPORT])("requires a browser session before querying or validating research", async (handler) => {
    mocks.requireApiSession.mockResolvedValue(null);
    const response = await handler(new Request("http://localhost/api/research?metric=unknown", { headers: { "x-api-key": "device-key" } }));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getResearch).not.toHaveBeenCalled();
  });

  it.each([GET, EXPORT])("passes the same exact scoped selection to comparison and CSV", async (handler) => {
    const response = await handler(new Request(url()));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getResearch).toHaveBeenCalledWith(selection);
  });

  it("exports an attachment with explicit validity and usable numerical values", async () => {
    mocks.getResearch.mockResolvedValue(analyzeResearch(selection, [{
      id: "1", applicationId: null, deviceId: "node-1", receivedAt: selection.since,
      serverReceivedAt: selection.since, decodedPayload: { temperature: 0 },
    }], []));
    const response = await EXPORT(new Request(url()));
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toContain("attachment;");
    expect(await response.text()).toContain('"°C",0,"validity_unspecified"');
  });

  it.each([GET, EXPORT])("rejects malformed filters before reading sources", async (handler) => {
    const invalid = url(); invalid.searchParams.append("metric", "humidity");
    expect((await handler(new Request(invalid))).status).toBe(400);
    expect(mocks.getResearch).not.toHaveBeenCalled();
  });

  it.each([GET, EXPORT])("returns explicit overflow without a partial result", async (handler) => {
    mocks.getResearch.mockRejectedValue(new ResearchError(422, "research-source-limit", "Choose a shorter range."));
    const response = await handler(new Request(url()));
    expect(response.status).toBe(422);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toMatchObject({ status: 422, detail: "Choose a shorter range." });
  });

  it("conceals database failure details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getResearch.mockRejectedValue(new Error("private database password"));
    const response = await GET(new Request(url()));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("password");
    log.mockRestore();
  });
});
