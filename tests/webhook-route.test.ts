import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ insert: vi.fn(), select: vi.fn() }));

vi.mock("@/db", () => ({ db: database }));
vi.mock("@/lib/env", () => ({
  getServerEnv: () => ({ TTN_WEBHOOK_SECRET: "test-webhook-secret-123456" }),
}));

import { POST } from "@/app/api/ttn/webhook/route";
import { sampleTTNUplink } from "./fixtures/ttn";

function webhookRequest(secret: string, body: string) {
  return new Request("http://localhost/api/ttn/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-ttn-webhook-secret": secret },
    body,
  });
}

describe("TTN webhook route", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects an invalid webhook secret without touching the database", async () => {
    const response = await POST(webhookRequest("wrong", JSON.stringify(sampleTTNUplink())));
    expect(response.status).toBe(401);
    expect(database.insert).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON with a valid machine secret", async () => {
    const response = await POST(webhookRequest("test-webhook-secret-123456", "{"));
    expect(response.status).toBe(400);
  });

  it("identifies required fields removed by TTN webhook filtering", async () => {
    const filtered: Partial<ReturnType<typeof sampleTTNUplink>> = structuredClone(sampleTTNUplink());
    delete filtered.end_device_ids;
    const response = await POST(
      webhookRequest("test-webhook-secret-123456", JSON.stringify(filtered)),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "Invalid TTN uplink",
      issues: [{ field: "end_device_ids" }],
    });
    expect(database.insert).not.toHaveBeenCalled();
  });

  it("accepts a valid machine-authenticated uplink without a browser session", async () => {
    database.insert
      .mockReturnValueOnce({
        values: () => ({ onConflictDoNothing: () => ({ returning: async () => [{ id: 42n }] }) }),
      })
      .mockReturnValueOnce({
        values: () => ({ onConflictDoNothing: async () => undefined }),
      });

    const response = await POST(webhookRequest("test-webhook-secret-123456", JSON.stringify(sampleTTNUplink())));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(database.insert).toHaveBeenCalledTimes(2);
  });
});
