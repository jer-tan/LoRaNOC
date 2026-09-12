import { describe, expect, it } from "vitest";

import {
  formatPayloadSummary,
  getDecodedPayloadWarnings,
  getSensorReadings,
} from "@/lib/formatters/sensors";
import { sampleWeatherStationUplinkMessage } from "./fixtures/ttn";

const exampleUplinkMessage = sampleWeatherStationUplinkMessage();

describe("sensor payload formatting", () => {
  it("labels CJMCU-9808 temperatures and unavailable versioned sensors", () => {
    expect(getSensorReadings({
      payload_version: 5, valid: { mcp9808: true }, mcp9808: { temperature_c: -3 },
    })).toEqual([{
      key: "mcp9808.temperature_c", label: "CJMCU-9808 Temperature",
      value: -3, formattedValue: "-3", unit: "°C", recognized: true, valid: true,
    }]);
    expect(getSensorReadings({ valid: { mcp9808: false, ds3231: false } })).toMatchObject([
      { key: "mcp9808.__status", formattedValue: "Invalid", valid: false },
      { key: "ds3231.__status", formattedValue: "Invalid", valid: false },
    ]);
  });

  it("extracts local decoder warnings from a raw-only uplink", () => {
    const raw = { f_port: 10, frm_payload: exampleUplinkMessage.frm_payload };
    expect(getDecodedPayloadWarnings({ uplink_message: raw })).toEqual([
      "RS485 solar-radiation reading unavailable",
    ]);
  });

  it("flattens the versioned nested payload into individually labelled readings", () => {
    const readings = getSensorReadings(exampleUplinkMessage);
    const byKey = Object.fromEntries(readings.map((reading) => [reading.key, reading]));

    expect(readings).toHaveLength(17);
    expect(byKey["bme280.temperature_c"]).toMatchObject({
      label: "BME280 Temperature",
      value: 22.83,
      formattedValue: "22.83",
      unit: "°C",
      valid: true,
    });
    expect(byKey["mpu6050.acceleration_g.x"]).toMatchObject({
      label: "MPU6050 Acceleration X",
      value: 0.087,
      unit: "g",
    });
    expect(byKey["mpu6050.gyroscope_dps.x"]).toMatchObject({
      label: "MPU6050 Gyroscope X",
      value: -2,
      unit: "°/s",
    });
    expect(byKey["solar_radiation.__status"]).toMatchObject({
      label: "Solar Irradiance",
      formattedValue: "Invalid",
      unit: null,
      valid: false,
    });
    expect(byKey["wind.speed_km_h"]).toMatchObject({ unit: "km/h" });
    expect(byKey.payload_version).toBeUndefined();
    expect(byKey["valid.bme280"]).toBeUndefined();
    expect(getDecodedPayloadWarnings(exampleUplinkMessage)).toEqual([
      "RS485 solar-radiation reading unavailable",
    ]);
    expect(getDecodedPayloadWarnings({ uplink_message: exampleUplinkMessage })).toEqual([
      "RS485 solar-radiation reading unavailable",
    ]);
  });

  it("marks values invalid using the payload validity flags", () => {
    const payload = structuredClone(exampleUplinkMessage);
    payload.decoded_payload.valid.bme280 = false;
    payload.decoded_payload.valid.wind_speed = false;

    const readings = getSensorReadings(payload);
    const temperature = readings.find((reading) => reading.key === "bme280.temperature_c");
    const wind = readings.find((reading) => reading.key === "wind.speed_m_s");

    expect(temperature).toMatchObject({ formattedValue: "Invalid", unit: null, valid: false });
    expect(wind).toMatchObject({ formattedValue: "Invalid", unit: null, valid: false });
  });

  it("keeps legacy flat fields and summarizes useful measurements first", () => {
    expect(getSensorReadings({ temperature: -2.5, humidity: 80 })).toMatchObject([
      { key: "temperature", unit: "°C" },
      { key: "humidity", unit: "%" },
    ]);

    expect(formatPayloadSummary(exampleUplinkMessage)).toBe(
      "BME280 Temperature: 22.83 °C · BME280 Humidity: 47.19 % · BME280 Pressure: 1,006.1 hPa · SHT45 Temperature: 22.75 °C · +13",
    );
    expect(getSensorReadings({ f_port: 10, decoded_payload: null })).toEqual([]);
  });
});
