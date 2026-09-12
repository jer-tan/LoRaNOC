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
    f_cnt?: number;
    frm_payload: string;
    decoded_payload?: Record<string, unknown>;
    rx_metadata: TestGateway[];
    settings: Record<string, unknown>;
    consumed_airtime?: string;
  };
  unexpected_ttn_field: { preserved: boolean };
}

export function sampleWeatherStationDecodedPayload() {
  return {
    bme280: {
      pressure_hpa: 1006.1,
      relative_humidity_percent: 47.19,
      temperature_c: 22.83,
    },
    gy906: {
      ambient_temperature_c: 23.17,
      object_temperature_c: 23.33,
    },
    mpu6050: {
      acceleration_g: { x: 0.087, y: -0.078, z: 1.055 },
      gyroscope_dps: { x: -2, y: -0.6, z: -2.09 },
      temperature_c: 23.89,
    },
    payload_version: 4,
    sht45: {
      relative_humidity_percent: 53.23,
      temperature_c: 22.75,
    },
    valid: {
      bme280: true,
      gy906: true,
      mpu6050: true,
      sht45: true,
      solar_radiation: false,
      wind_speed: true,
    },
    wind: { speed_km_h: 0, speed_m_s: 0 },
  };
}

export function sampleWeatherStationUplinkMessage() {
  return {
    f_port: 10,
    frm_payload: "BC8I4xTLCQ0JHQjrEm8nTQBX/7IEH/84/8T/LwlVAAAAAA==",
    decoded_payload: sampleWeatherStationDecodedPayload(),
    decoded_payload_warnings: ["RS485 solar-radiation reading unavailable"],
    rx_metadata: [
      {
        gateway_ids: { gateway_id: "test" },
        rssi: 42,
        channel_rssi: 42,
        snr: 4.2,
      },
    ],
    settings: {
      data_rate: {
        lora: {
          bandwidth: 125_000,
          spreading_factor: 7,
        },
      },
      frequency: "868000000",
    },
  };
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
