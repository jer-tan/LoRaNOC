import { config } from "dotenv";

async function main() {
  config({ path: [".env.local", ".env"] });

  const secret = process.env.TTN_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("TTN_WEBHOOK_SECRET is required in .env.local, .env, or the shell environment.");
  }

  const baseUrl = (process.env.TEST_UPLINK_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const now = new Date();
  const fCnt = Math.floor(now.getTime() / 1000);

  const payload = {
  end_device_ids: {
    device_id: process.env.TEST_DEVICE_ID ?? "uhi-node-01",
    application_ids: { application_id: "uhi-monitor" },
    dev_eui: "70B3D57ED006ABCD",
  },
  correlation_ids: [`test:uplink:${now.toISOString()}`],
  received_at: now.toISOString(),
  uplink_message: {
    f_port: 1,
    f_cnt: fCnt,
    frm_payload: "AQIDBA==",
    decoded_payload: {
      temperature: 31.4,
      humidity: 71,
      wind_speed: 2.1,
      solar_radiation: 526,
      pressure: 1008.5,
    },
    rx_metadata: [
      {
        gateway_ids: { gateway_id: "sunway-relay-gateway-01" },
        rssi: -82,
        channel_rssi: -82,
        snr: 7.5,
      },
      {
        gateway_ids: { gateway_id: "campus-roof-gateway-02" },
        rssi: -96,
        channel_rssi: -97,
        snr: 3.2,
      },
    ],
    settings: {
      data_rate: { lora: { bandwidth: 125000, spreading_factor: 7, coding_rate: "4/5" } },
      frequency: "923200000",
    },
    consumed_airtime: "0.061696s",
  },
  };

  const response = await fetch(`${baseUrl}/api/ttn/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-TTN-Webhook-Secret": secret,
    },
    body: JSON.stringify(payload),
  });

  const body = await response.text();
  if (!response.ok) throw new Error(`Webhook returned ${response.status}: ${body}`);
  console.info(`Accepted test uplink for ${payload.end_device_ids.device_id}: ${body}`);
}

void main();
