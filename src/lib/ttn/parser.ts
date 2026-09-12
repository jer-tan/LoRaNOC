import { createDeduplicationId } from "@/lib/ttn/deduplication";
import { resolveDecodedPayload } from "@/lib/ttn/decoder";
import type {
  JsonObject,
  JsonValue,
  ParsedGatewayReception,
  ParsedTTNUplink,
} from "@/lib/ttn/types";
import { ttnUplinkSchema } from "@/lib/ttn/validation";

function asDate(value: unknown) {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function asInteger(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

function asBigInt(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}

function asNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asObject(value: unknown): JsonObject | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
}

export function parseTTNUplink(input: unknown): ParsedTTNUplink {
  const payload = ttnUplinkSchema.parse(input);
  const uplink = payload.uplink_message;
  const settings = asObject(uplink.settings);
  const dataRate = asObject(settings?.data_rate);
  const lora = asObject(dataRate?.lora);

  const gatewayReceptions: ParsedGatewayReception[] = (uplink.rx_metadata ?? []).map(
    (metadata) => ({
      gatewayId: metadata.gateway_ids?.gateway_id ?? null,
      rssi: asNumber(metadata.rssi),
      channelRssi: asNumber(metadata.channel_rssi),
      snr: asNumber(metadata.snr),
      receivedAt: asDate(metadata.received_at),
      rawMetadata: metadata as JsonObject,
    }),
  );

  const strongestGateway = [...gatewayReceptions].sort(
    (left, right) => (right.rssi ?? Number.NEGATIVE_INFINITY) - (left.rssi ?? Number.NEGATIVE_INFINITY),
  )[0];

  return {
    deduplicationId: createDeduplicationId(payload),
    deviceId: payload.end_device_ids.device_id,
    applicationId: payload.end_device_ids.application_ids?.application_id ?? null,
    devEui: payload.end_device_ids.dev_eui ?? null,
    receivedAt: asDate(payload.received_at),
    fPort: asInteger(uplink.f_port),
    fCnt: asBigInt(uplink.f_cnt),
    frmPayload: uplink.frm_payload ?? null,
    decodedPayload: resolveDecodedPayload({
      decodedPayload: uplink.decoded_payload,
      frmPayload: uplink.frm_payload ?? null,
      fPort: asInteger(uplink.f_port),
    }) as JsonValue | null,
    rawPayload: payload as JsonObject,
    gatewayId: strongestGateway?.gatewayId ?? null,
    rssi: strongestGateway?.rssi ?? null,
    snr: strongestGateway?.snr ?? null,
    frequency: asBigInt(settings?.frequency),
    spreadingFactor: asInteger(lora?.spreading_factor),
    bandwidth: asInteger(lora?.bandwidth),
    consumedAirtime: uplink.consumed_airtime ?? null,
    gatewayReceptions,
  };
}
