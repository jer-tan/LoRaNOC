import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ insert: vi.fn(), select: vi.fn() }));

vi.mock("@/db", () => ({ db: database }));
vi.mock("@/lib/env", () => ({
  getServerEnv: () => ({ TTN_WEBHOOK_SECRET: "test-webhook-secret-123456" }),
}));

import { POST } from "@/app/api/ttn/webhook/route";
import { ttnGatewayReceptions, ttnIngestionHourly, ttnUplinks } from "@/db/schema";
import { sampleTTNUplink } from "./fixtures/ttn";

function webhookRequest(secret: string, body: string, contentLength?: number) {
  return new Request("http://localhost/api/ttn/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-ttn-webhook-secret": secret,
      ...(contentLength === undefined ? {} : { "content-length": String(contentLength) }),
    },
    body,
  });
}

const secret = "test-webhook-secret-123456";
const validBody = () => JSON.stringify(sampleTTNUplink());

describe("TTN webhook route", () => {
  let metricValues: ReturnType<typeof vi.fn>;
  let uplinkValues: ReturnType<typeof vi.fn>;
  let receptionValues: ReturnType<typeof vi.fn>;
  let metricFailure: boolean;
  let persistenceFailure: "uplink" | "receptions" | null;
  let duplicate: boolean;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    metricFailure = false;
    persistenceFailure = null;
    duplicate = false;
    metricValues = vi.fn(() => ({ onConflictDoUpdate: async () => {
      if (metricFailure) throw new Error("database password=private-key");
    } }));
    uplinkValues = vi.fn(() => ({ onConflictDoNothing: () => ({ returning: async () => {
      if (persistenceFailure === "uplink") throw new Error("database password=private-key");
      return duplicate ? [] : [{ id: 42n }];
    } }) }));
    receptionValues = vi.fn(() => ({ onConflictDoNothing: async () => {
      if (persistenceFailure === "receptions") throw new Error("database password=private-key");
    } }));
    database.insert.mockImplementation((table) => {
      if (table === ttnUplinks) return { values: uplinkValues };
      if (table === ttnGatewayReceptions) return { values: receptionValues };
      if (table === ttnIngestionHourly) return { values: metricValues };
      throw new Error("Unexpected table");
    });
    database.select.mockReturnValue({ from: () => ({ where: () => ({ limit: async () => [{ id: 42n }] }) }) });
  });

  afterEach(() => vi.restoreAllMocks());

  function expectOutcome(outcome: "accepted" | "duplicates" | "invalid" | "failures") {
    expect(metricValues).toHaveBeenCalledTimes(1);
    expect(metricValues.mock.calls[0]?.[0]).toMatchObject({
      accepted: outcome === "accepted" ? 1 : 0,
      duplicates: outcome === "duplicates" ? 1 : 0,
      invalid: outcome === "invalid" ? 1 : 0,
      failures: outcome === "failures" ? 1 : 0,
    });
  }

  it("rejects an invalid webhook secret without reading or writing the database", async () => {
    const response = await POST(webhookRequest("wrong", validBody()));
    expect(response.status).toBe(401);
    expect(database.insert).not.toHaveBeenCalled();
    expect(database.select).not.toHaveBeenCalled();
  });

  it("counts authenticated malformed JSON as an invalid delivery", async () => {
    const response = await POST(webhookRequest(secret, "{"));
    expect(response.status).toBe(400);
    expectOutcome("invalid");
    expect(uplinkValues).not.toHaveBeenCalled();
  });

  it("identifies filtered required fields and counts the invalid delivery", async () => {
    const filtered: Partial<ReturnType<typeof sampleTTNUplink>> = structuredClone(sampleTTNUplink());
    delete filtered.end_device_ids;
    const response = await POST(webhookRequest(secret, JSON.stringify(filtered)));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "Invalid TTN uplink", issues: [{ field: "end_device_ids" }] });
    expectOutcome("invalid");
    expect(uplinkValues).not.toHaveBeenCalled();
  });

  it.each(["declared", "actual"])("counts %s oversized authenticated bodies as invalid", async (mode) => {
    const response = await POST(webhookRequest(secret, mode === "actual" ? "x".repeat(1_048_577) : validBody(), mode === "declared" ? 1_048_577 : undefined));
    expect(response.status).toBe(413);
    expectOutcome("invalid");
    expect(uplinkValues).not.toHaveBeenCalled();
  });

  it("counts a new machine-authenticated uplink after both storage writes succeed", async () => {
    const response = await POST(webhookRequest(secret, validBody()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expectOutcome("accepted");
    expect(uplinkValues.mock.calls[0]?.[0]).toMatchObject({ deviceId: "uhi-node-01" });
    expect(receptionValues.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it("counts a successful duplicate retry separately and retries its reception writes", async () => {
    duplicate = true;
    const response = await POST(webhookRequest(secret, validBody()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expectOutcome("duplicates");
    expect(database.select).toHaveBeenCalledOnce();
    expect(receptionValues.mock.calls[0]?.[0]).toMatchObject([{ uplinkId: 42n }, { uplinkId: 42n }]);
  });

  it.each(["uplink", "receptions"] as const)("counts a %s storage failure as a failed request", async (failure) => {
    persistenceFailure = failure;
    const response = await POST(webhookRequest(secret, validBody()));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Unable to store uplink" });
    expectOutcome("failures");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private-key");
  });

  it.each([
    { mode: "accepted", status: 200 },
    { mode: "duplicate", status: 200 },
    { mode: "invalid", status: 400 },
    { mode: "oversized", status: 413 },
    { mode: "persistence", status: 500 },
  ])("preserves the $mode response when metrics persistence fails", async ({ mode, status }) => {
    metricFailure = true;
    duplicate = mode === "duplicate";
    persistenceFailure = mode === "persistence" ? "uplink" : null;
    const response = await POST(webhookRequest(secret, mode === "invalid" ? "{" : validBody(), mode === "oversized" ? 1_048_577 : undefined));
    expect(response.status).toBe(status);
    expect(metricValues).toHaveBeenCalledOnce();
    const responseText = await response.text();
    expect(responseText).not.toContain("private-key");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private-key");
    if (status === 200) expect(JSON.parse(responseText)).toEqual({ success: true });
  });
});
