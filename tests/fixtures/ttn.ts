interface TestGateway {
  gateway_ids: { gateway_id: string };
  rssi?: number;
  channel_rssi?: number;
  snr?: number;
}

interface TestUplink {
  end_device_ids: {
    device_id: string;
    application_ids: { application_id: string };
    dev_eui: string;
  };
  correlation_ids?: string[];
  received_at: string;
  uplink_message: {
    f_port: number;
    f_cnt: number;
    frm_payload: string;
    decoded_payload?: Record<string, unknown>;
    rx_metadata: TestGateway[];
    settings: Record<string, unknown>;
    consumed_airtime: string;
  };
  unexpected_ttn_field: { preserved: boolean };
}

export function sampleTTNUplink(): TestUplink {
  return {
    end_device_ids: {
      device_id: "uhi-node-01",
      application_ids: { application_id: "uhi-monitor" },
      dev_eui: "70B3D57ED006ABCD",
    },
    correlation_ids: ["gs:uplink:test-001"],
    received_at: "2026-08-14T09:12:34.123Z",
    uplink_message: {
      f_port: 1,
      f_cnt: 152,
      frm_payload: "AQIDBA==",
      decoded_payload: {
        temperature: 31.4,
        humidity: 71,
        unknown_probe: { channel: 7, value: true },
      },
      rx_metadata: [
        { gateway_ids: { gateway_id: "weak-gateway" }, rssi: -101, snr: 2.2 },
        { gateway_ids: { gateway_id: "strong-gateway" }, rssi: -82, channel_rssi: -83, snr: 7.5 },
      ],
      settings: {
        data_rate: { lora: { bandwidth: 125000, spreading_factor: 7 } },
        frequency: "923200000",
      },
      consumed_airtime: "0.061696s",
    },
    unexpected_ttn_field: { preserved: true },
  };
}
