import type { JsonObject } from "@/lib/ttn/types";

export type DecodeResult = { data: JsonObject; warnings?: string[]; errors?: never }
  | { errors: string[]; data?: never; warnings?: never };

// Weather-station FPort 10 format, matching the device's TTN uplink formatter.
export function decodeUplink(input: { bytes: ArrayLike<number>; fPort: number | null }): DecodeResult {
  const { bytes, fPort } = input;
  if (fPort !== 10) return { errors: [`Expected LoRaWAN FPort 10, received ${fPort}`] };
  if (bytes.length < 1) return { errors: ["Payload is empty"] };

  const version = bytes[0];
  if (version !== 3 && version !== 4 && version !== 5) {
    return { errors: [`Unsupported payload version: ${version}`] };
  }
  const expectedLength = version === 3 ? 44 : version === 4 ? 34 : 36;
  if (bytes.length !== expectedLength) {
    return { errors: [`Payload version ${version} must contain exactly ${expectedLength} bytes`] };
  }

  function u16(offset: number) {
    return (bytes[offset] << 8) | bytes[offset + 1];
  }
  function i16(offset: number) {
    const value = u16(offset);
    return value & 0x8000 ? value - 0x10000 : value;
  }
  function twoDigits(value: number) {
    return String(value).padStart(2, "0");
  }

  const legacy = version === 3;
  const measurementOffset = legacy ? 3 : 2;
  const solarOffset = legacy ? 40 : 30;
  const windOffset = legacy ? 42 : 32;
  const validMask = bytes[1];
  const valid: Record<string, boolean> = {
    sht45: Boolean(validMask & 0x01),
    gy906: Boolean(validMask & 0x02),
    bme280: Boolean(validMask & 0x04),
    mpu6050: Boolean(validMask & 0x08),
    solar_radiation: Boolean(validMask & (legacy ? 0x20 : 0x10)),
    wind_speed: Boolean(validMask & (legacy ? 0x40 : 0x20)),
  };
  if (legacy) valid.ds3231 = Boolean(validMask & 0x10);
  if (version === 5) valid.mcp9808 = Boolean(validMask & 0x40);
  const data: JsonObject = { payload_version: version, valid };
  const warnings: string[] = [];

  if (valid.sht45) {
    data.sht45 = {
      temperature_c: i16(measurementOffset) / 100,
      relative_humidity_percent: u16(measurementOffset + 2) / 100,
    };
  } else warnings.push("SHT45 reading unavailable");

  if (valid.gy906) {
    data.gy906 = {
      ambient_temperature_c: i16(measurementOffset + 4) / 100,
      object_temperature_c: i16(measurementOffset + 6) / 100,
    };
  } else warnings.push("GY-906 reading unavailable");

  if (valid.bme280) {
    data.bme280 = {
      temperature_c: i16(measurementOffset + 8) / 100,
      relative_humidity_percent: u16(measurementOffset + 10) / 100,
      pressure_hpa: u16(measurementOffset + 12) / 10,
    };
  } else warnings.push("BME280 reading unavailable");

  if (valid.mpu6050) {
    data.mpu6050 = {
      acceleration_g: {
        x: i16(measurementOffset + 14) / 1000,
        y: i16(measurementOffset + 16) / 1000,
        z: i16(measurementOffset + 18) / 1000,
      },
      gyroscope_dps: {
        x: i16(measurementOffset + 20) / 100,
        y: i16(measurementOffset + 22) / 100,
        z: i16(measurementOffset + 24) / 100,
      },
      temperature_c: i16(measurementOffset + 26) / 100,
    };
  } else warnings.push("MPU-6050 reading unavailable");

  if (legacy && valid.ds3231) {
    const oscillatorStopped = Boolean(bytes[2] & 0x01);
    data.ds3231 = {
      rtc_datetime_myt: `${u16(31)}-${twoDigits(bytes[33])}-${twoDigits(bytes[34])}T${twoDigits(bytes[35])}:${twoDigits(bytes[36])}:${twoDigits(bytes[37])}+08:00`,
      time_valid: !oscillatorStopped,
      temperature_c: i16(38) / 100,
    };
    if (oscillatorStopped) warnings.push("DS3231 oscillator-stop flag is set; set the RTC time");
  } else if (legacy) warnings.push("DS3231 reading unavailable");

  if (valid.solar_radiation) {
    data.solar_radiation = { irradiance_w_m2: u16(solarOffset) / 10 };
  } else warnings.push("RS485 solar-radiation reading unavailable");

  if (valid.wind_speed) {
    data.wind = {
      speed_m_s: u16(windOffset) / 100,
      speed_km_h: Math.round(u16(windOffset) * 3.6) / 100,
    };
  } else warnings.push("GPIO7 wind-speed reading unavailable");

  if (version === 5) {
    if (valid.mcp9808) data.mcp9808 = { temperature_c: i16(34) / 100 };
    else warnings.push("CJMCU-9808 reading unavailable");
  }

  return warnings.length > 0 ? { data, warnings } : { data };
}

export function decodeFrmPayload(frmPayload: string, fPort: number | null): DecodeResult {
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(frmPayload), (character) => character.charCodeAt(0));
  } catch {
    return { errors: ["Payload is not valid Base64"] };
  }
  return decodeUplink({ bytes, fPort });
}

// Preserve TTN's formatter output; decode raw bytes when it is absent.
// Used for both new uplinks and previously stored rows.
export function resolveDecodedPayload(input: {
  decodedPayload: unknown;
  frmPayload: string | null;
  fPort: number | null;
}) {
  return input.decodedPayload ?? (input.frmPayload === null
    ? null
    : decodeFrmPayload(input.frmPayload, input.fPort).data ?? null);
}
