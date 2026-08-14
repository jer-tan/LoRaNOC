export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export interface TTNGatewayMetadata {
  [key: string]: unknown;
  gateway_ids?: JsonObject & { gateway_id?: string };
  rssi?: number;
  channel_rssi?: number;
  snr?: number;
  received_at?: string;
}

export interface TTNUplinkRequest {
  [key: string]: unknown;
  end_device_ids: JsonObject & {
    device_id: string;
    application_ids?: JsonObject & { application_id?: string };
    dev_eui?: string;
    join_eui?: string;
  };
  correlation_ids?: string[];
  received_at?: string;
  uplink_message: JsonObject & {
    f_port?: number;
    f_cnt?: number | string;
    frm_payload?: string;
    decoded_payload?: JsonValue;
    rx_metadata?: TTNGatewayMetadata[];
    settings?: JsonObject;
    consumed_airtime?: string;
  };
}

export interface ParsedGatewayReception {
  gatewayId: string | null;
  rssi: number | null;
  channelRssi: number | null;
  snr: number | null;
  receivedAt: Date | null;
  rawMetadata: JsonObject;
}

export interface ParsedTTNUplink {
  deduplicationId: string;
  deviceId: string;
  applicationId: string | null;
  devEui: string | null;
  receivedAt: Date | null;
  fPort: number | null;
  fCnt: bigint | null;
  frmPayload: string | null;
  decodedPayload: JsonValue | null;
  rawPayload: JsonObject;
  gatewayId: string | null;
  rssi: number | null;
  snr: number | null;
  frequency: bigint | null;
  spreadingFactor: number | null;
  bandwidth: number | null;
  consumedAirtime: string | null;
  gatewayReceptions: ParsedGatewayReception[];
}
