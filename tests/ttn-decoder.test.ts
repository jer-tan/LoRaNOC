import { describe, expect, it } from "vitest";

import { decodeFrmPayload, decodeUplink, resolveDecodedPayload } from "@/lib/ttn/decoder";
import { sampleWeatherStationUplinkMessage } from "./fixtures/ttn";

// Fixed wire values: -2.5°C, 53.23%, 23.17°C, -10°C, 22.83°C,
// 47.19%, 1006.1 hPa, [0.087, -0.078, 1.055] g,
// [-2, -0.6, -2.09] °/s, 23.89°C.
const measurements = "ff0614cb090dfc1808eb126f274d0057ffb2041fff38ffc4ff2f0955";
const expectedMeasurements = {
  sht45: { temperature_c: -2.5, relative_humidity_percent: 53.23 },
  gy906: { ambient_temperature_c: 23.17, object_temperature_c: -10 },
  bme280: { temperature_c: 22.83, relative_humidity_percent: 47.19, pressure_hpa: 1006.1 },
  mpu6050: {
    acceleration_g: { x: 0.087, y: -0.078, z: 1.055 },
    gyroscope_dps: { x: -2, y: -0.6, z: -2.09 },
    temperature_c: 23.89,
  },
  solar_radiation: { irradiance_w_m2: 850.5 },
  wind: { speed_m_s: 1.23, speed_km_h: 4.43 },
};

function decodeHex(hex: string) {
  return decodeUplink({ bytes: Buffer.from(hex, "hex"), fPort: 10 });
}

describe("weather-station decoder", () => {
  it("matches the captured version 4 payload", () => {
    const sample = sampleWeatherStationUplinkMessage();
    expect(decodeFrmPayload(sample.frm_payload, sample.f_port)).toEqual({
      data: sample.decoded_payload,
      warnings: sample.decoded_payload_warnings,
    });
  });

  it.each([4, 5])("decodes version %i with signed values and correct scaling", (version) => {
    const result = decodeHex(`${version === 4 ? "043f" : "057f"}${measurements}2139007b${version === 5 ? "fed4" : ""}`);
    expect(result).toEqual({ data: {
      payload_version: version,
      valid: {
        sht45: true, gy906: true, bme280: true, mpu6050: true,
        solar_radiation: true, wind_speed: true,
        ...(version === 5 ? { mcp9808: true } : {}),
      },
      ...expectedMeasurements,
      ...(version === 5 ? { mcp9808: { temperature_c: -3 } } : {}),
    } });
  });

  it("decodes the legacy offsets and RTC timestamp", () => {
    expect(decodeHex(`037f00${measurements}07ea090c080506ff9c2139007b`)).toEqual({ data: {
      payload_version: 3,
      valid: {
        sht45: true, gy906: true, bme280: true, mpu6050: true,
        ds3231: true, solar_radiation: true, wind_speed: true,
      },
      ...expectedMeasurements,
      ds3231: {
        rtc_datetime_myt: "2026-09-12T08:05:06+08:00",
        time_valid: true,
        temperature_c: -1,
      },
    } });
    expect(decodeHex(`037f01${measurements}07ea090c080506ff9c2139007b`)).toMatchObject({
      data: { ds3231: { time_valid: false } },
      warnings: ["DS3231 oscillator-stop flag is set; set the RTC time"],
    });
  });

  it.each([[3, 44, 7], [4, 34, 6], [5, 36, 7]])(
    "omits unavailable measurements for version %i", (version, length, warningCount) => {
      const bytes = new Uint8Array(length);
      bytes[0] = version;
      const result = decodeUplink({ bytes, fPort: 10 });
      expect(Object.keys(result.data!)).toEqual(["payload_version", "valid"]);
      expect(result.data!.valid).toEqual({
        sht45: false, gy906: false, bme280: false, mpu6050: false,
        solar_radiation: false, wind_speed: false,
        ...(version === 3 ? { ds3231: false } : {}),
        ...(version === 5 ? { mcp9808: false } : {}),
      });
      expect(result.warnings).toHaveLength(warningCount);
      if (version === 5) expect(result.warnings).toContain("CJMCU-9808 reading unavailable");
      if (version === 3) expect(result.warnings).toContain("DS3231 reading unavailable");
    },
  );

  it.each([[3, 44], [4, 34], [5, 36]])("requires the exact version %i length", (version, length) => {
    for (const size of [length - 1, length + 1]) {
      const bytes = new Uint8Array(size);
      bytes[0] = version;
      expect(decodeUplink({ bytes, fPort: 10 })).toEqual({
        errors: [`Payload version ${version} must contain exactly ${length} bytes`],
      });
    }
  });

  it("rejects wrong ports, empty payloads, unknown versions, and malformed Base64", () => {
    expect(decodeUplink({ bytes: [], fPort: 1 })).toEqual({ errors: ["Expected LoRaWAN FPort 10, received 1"] });
    expect(decodeUplink({ bytes: [], fPort: 10 })).toEqual({ errors: ["Payload is empty"] });
    expect(decodeHex("06")).toEqual({ errors: ["Unsupported payload version: 6"] });
    expect(decodeFrmPayload("%%%", 10)).toEqual({ errors: ["Payload is not valid Base64"] });
  });

  it("resolves stored raw-only rows and preserves existing TTN output", () => {
    const sample = sampleWeatherStationUplinkMessage();
    const row = { decodedPayload: null, frmPayload: sample.frm_payload, fPort: 10 };
    expect(resolveDecodedPayload(row)).toEqual(sample.decoded_payload);
    expect(resolveDecodedPayload({ ...row, decodedPayload: { custom: 42 } })).toEqual({ custom: 42 });
    expect(resolveDecodedPayload({ ...row, fPort: 1 })).toBeNull();
    expect(resolveDecodedPayload({ ...row, frmPayload: null })).toBeNull();
  });
});
