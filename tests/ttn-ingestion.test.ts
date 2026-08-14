import { describe, expect, it } from "vitest";

import { createDeduplicationId } from "@/lib/ttn/deduplication";
import { parseTTNUplink } from "@/lib/ttn/parser";
import { ttnUplinkSchema } from "@/lib/ttn/validation";
import { isValidWebhookSecret } from "@/lib/ttn/webhook-auth";
import { sampleTTNUplink } from "./fixtures/ttn";

describe("TTN uplink parsing", () => {
  it("extracts normalized values and preserves the complete request", () => {
    const raw = sampleTTNUplink();
    const parsed = parseTTNUplink(raw);

    expect(parsed.deviceId).toBe("uhi-node-01");
    expect(parsed.gatewayId).toBe("strong-gateway");
    expect(parsed.rssi).toBe(-82);
    expect(parsed.snr).toBe(7.5);
    expect(parsed.frequency).toBe(923200000n);
    expect(parsed.spreadingFactor).toBe(7);
    expect(parsed.gatewayReceptions).toHaveLength(2);
    expect(parsed.rawPayload).toEqual(raw);
    expect(parsed.rawPayload.unexpected_ttn_field).toEqual({ preserved: true });
  });

  it("accepts missing decoded payload, RSSI, and SNR", () => {
    const raw = sampleTTNUplink();
    delete raw.uplink_message.decoded_payload;
    raw.uplink_message.rx_metadata = [{ gateway_ids: { gateway_id: "gateway-without-signal" } }];
    const parsed = parseTTNUplink(raw);
    expect(parsed.decodedPayload).toBeNull();
    expect(parsed.rssi).toBeNull();
    expect(parsed.snr).toBeNull();
  });

  it("keeps arbitrary decoded sensor fields", () => {
    const parsed = parseTTNUplink(sampleTTNUplink());
    expect(parsed.decodedPayload).toMatchObject({ unknown_probe: { channel: 7, value: true } });
  });

  it("rejects malformed uplink structures", () => {
    expect(() => parseTTNUplink({ uplink_message: {} })).toThrow();
    expect(ttnUplinkSchema.safeParse("not-json-object").success).toBe(false);
  });
});

describe("TTN deduplication", () => {
  it("produces the same identifier for a retried webhook", () => {
    const payload = ttnUplinkSchema.parse(sampleTTNUplink());
    expect(createDeduplicationId(payload)).toBe(createDeduplicationId(ttnUplinkSchema.parse(structuredClone(sampleTTNUplink()))));
  });

  it("does not collapse legitimate fallback uplinks with different receive times", () => {
    const first = sampleTTNUplink();
    const second = sampleTTNUplink();
    delete first.correlation_ids;
    delete second.correlation_ids;
    second.received_at = "2026-08-14T09:12:35.123Z";
    expect(createDeduplicationId(ttnUplinkSchema.parse(first))).not.toBe(createDeduplicationId(ttnUplinkSchema.parse(second)));
  });
});

describe("webhook authentication", () => {
  it("accepts only the exact secret", () => {
    expect(isValidWebhookSecret("correct-secret", "correct-secret")).toBe(true);
    expect(isValidWebhookSecret("wrong-secret", "correct-secret")).toBe(false);
    expect(isValidWebhookSecret(null, "correct-secret")).toBe(false);
  });
});
