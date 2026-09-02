import { describe, expect, it } from "vitest";

import { formatPayloadSummary, getSensorReadings } from "@/lib/formatters/sensors";
import { sampleWeatherStationUplinkMessage } from "./fixtures/ttn";

const exampleUplinkMessage = sampleWeatherStationUplinkMessage();

describe("sensor payload formatting", () => {
  it("flattens the versioned nested payload into individually labelled readings", () => {
    const readings = getSensorReadings(exampleUplinkMessage);
    const byKey = Object.fromEntries(readings.map((reading) => [reading.key, reading]));

    expect(readings).toHaveLength(19);
    expect(byKey["bme280.temperature_c"]).toMatchObject({
      label: "BME280 Temperature",
      value: -1.23,
      formattedValue: "-1.23",
      unit: "°C",
      valid: true,
    });
    expect(byKey["mpu6050.acceleration_g.x"]).toMatchObject({
      label: "MPU6050 Acceleration X",
      value: -1.001,
      unit: "g",
    });
    expect(byKey["mpu6050.gyroscope_dps.x"]).toMatchObject({
      label: "MPU6050 Gyroscope X",
      value: -12.34,
      unit: "°/s",
    });
    expect(byKey["solar_radiation.irradiance_w_m2"]).toMatchObject({
      label: "Solar Irradiance",
      value: 987.6,
      unit: "W/m²",
    });
    expect(byKey["wind.speed_km_h"]).toMatchObject({ unit: "km/h" });
    expect(byKey.payload_version).toBeUndefined();
    expect(byKey["valid.bme280"]).toBeUndefined();
    expect(byKey["ds3231.time_valid"]).toBeUndefined();
  });

  it("marks values invalid using the payload validity flags", () => {
    const payload = structuredClone(exampleUplinkMessage);
    payload.decoded_payload.valid.bme280 = false;
    payload.decoded_payload.valid.wind_speed = false;
    payload.decoded_payload.ds3231.time_valid = false;

    const readings = getSensorReadings(payload);
    const temperature = readings.find((reading) => reading.key === "bme280.temperature_c");
    const wind = readings.find((reading) => reading.key === "wind.speed_m_s");
    const rtc = readings.find((reading) => reading.key === "ds3231.rtc_datetime_myt");

    expect(temperature).toMatchObject({ formattedValue: "Invalid", unit: null, valid: false });
    expect(wind).toMatchObject({ formattedValue: "Invalid", unit: null, valid: false });
    expect(rtc).toMatchObject({ formattedValue: "Invalid", unit: null, valid: false });
  });

  it("keeps legacy flat fields and summarizes useful measurements first", () => {
    expect(getSensorReadings({ temperature: -2.5, humidity: 80 })).toMatchObject([
      { key: "temperature", unit: "°C" },
      { key: "humidity", unit: "%" },
    ]);

    expect(formatPayloadSummary(exampleUplinkMessage)).toBe(
      "BME280 Temperature: -1.23 °C · BME280 Humidity: 45.67 % · BME280 Pressure: 1,013.2 hPa · SHT45 Temperature: -12.34 °C · +15",
    );
    expect(getSensorReadings({ f_port: 10, decoded_payload: null })).toEqual([]);
  });
});
