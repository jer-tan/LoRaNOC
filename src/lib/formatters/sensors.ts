export interface SensorReading {
  key: string;
  label: string;
  value: unknown;
  formattedValue: string;
  unit: string | null;
  recognized: boolean;
  valid: boolean | null;
}

interface SensorFieldDefinition {
  label: string;
  unit: string | null;
}

const SENSOR_FIELDS: Record<string, SensorFieldDefinition> = {
  // Current, versioned weather-station payload.
  "bme280.temperature_c": { label: "BME280 Temperature", unit: "°C" },
  "bme280.relative_humidity_percent": { label: "BME280 Humidity", unit: "%" },
  "bme280.pressure_hpa": { label: "BME280 Pressure", unit: "hPa" },
  "sht45.temperature_c": { label: "SHT45 Temperature", unit: "°C" },
  "sht45.relative_humidity_percent": { label: "SHT45 Humidity", unit: "%" },
  "gy906.ambient_temperature_c": { label: "GY906 Ambient Temperature", unit: "°C" },
  "gy906.object_temperature_c": { label: "GY906 Object Temperature", unit: "°C" },
  "solar_radiation.irradiance_w_m2": { label: "Solar Irradiance", unit: "W/m²" },
  "wind.speed_m_s": { label: "Wind Speed", unit: "m/s" },
  "wind.speed_km_h": { label: "Wind Speed", unit: "km/h" },
  "ds3231.rtc_datetime_myt": { label: "RTC Date & Time", unit: null },
  "ds3231.temperature_c": { label: "DS3231 Temperature", unit: "°C" },
  "mpu6050.temperature_c": { label: "MPU6050 Temperature", unit: "°C" },
  "mpu6050.acceleration_g.x": { label: "MPU6050 Acceleration X", unit: "g" },
  "mpu6050.acceleration_g.y": { label: "MPU6050 Acceleration Y", unit: "g" },
  "mpu6050.acceleration_g.z": { label: "MPU6050 Acceleration Z", unit: "g" },
  "mpu6050.gyroscope_dps.x": { label: "MPU6050 Gyroscope X", unit: "°/s" },
  "mpu6050.gyroscope_dps.y": { label: "MPU6050 Gyroscope Y", unit: "°/s" },
  "mpu6050.gyroscope_dps.z": { label: "MPU6050 Gyroscope Z", unit: "°/s" },

  // Legacy flat payload fields remain supported.
  temperature: { label: "Temperature", unit: "°C" },
  humidity: { label: "Humidity", unit: "%" },
  wind_speed: { label: "Wind Speed", unit: "m/s" },
  solar_radiation: { label: "Solar Radiation", unit: "W/m²" },
  surface_temperature: { label: "Surface Temperature", unit: "°C" },
  globe_temperature: { label: "Globe Temperature", unit: "°C" },
  pressure: { label: "Pressure", unit: "hPa" },
};

const SENSOR_FIELD_ORDER = Object.keys(SENSOR_FIELDS);
const PAYLOAD_METADATA_PATHS = new Set(["payload_version", "ds3231.time_valid"]);
const MAX_SENSOR_READINGS = 64;
const MAX_NESTING_DEPTH = 8;

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function humanize(path: string) {
  return path
    .split(".")
    .map((part) => part.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()))
    .join(" · ");
}

function formatValue(value: unknown) {
  if (typeof value === "number") {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value);
  }
  if (typeof value === "string" || typeof value === "boolean") return String(value);
  if (value === null) return "null";
  return JSON.stringify(value) ?? String(value);
}

function decodedPayloadFrom(value: unknown): Record<string, unknown> | null {
  if (!isObject(value)) return null;
  if (Object.hasOwn(value, "decoded_payload")) {
    return isObject(value.decoded_payload) ? value.decoded_payload : null;
  }
  return value;
}

function sensorValidity(payload: Record<string, unknown>, path: string) {
  const sensor = path.split(".")[0];
  if (path === "ds3231.rtc_datetime_myt") {
    const rtc = isObject(payload.ds3231) ? payload.ds3231 : null;
    if (rtc?.time_valid === false) return false;
  }

  const validityKey = sensor === "wind" ? "wind_speed" : sensor;
  const validity = isObject(payload.valid) ? payload.valid[validityKey] : undefined;
  if (typeof validity === "boolean") return validity;

  if (path === "ds3231.rtc_datetime_myt") {
    const rtc = isObject(payload.ds3231) ? payload.ds3231 : null;
    if (rtc?.time_valid === true) return true;
  }

  return null;
}

function flattenLeaves(
  value: Record<string, unknown>,
  prefix = "",
  depth = 0,
  result: Array<[string, unknown]> = [],
) {
  if (depth > MAX_NESTING_DEPTH || result.length >= MAX_SENSOR_READINGS) return result;

  for (const [key, child] of Object.entries(value)) {
    if (result.length >= MAX_SENSOR_READINGS) break;
    const path = prefix ? `${prefix}.${key}` : key;
    if (path === "valid" || path.startsWith("valid.") || PAYLOAD_METADATA_PATHS.has(path)) continue;

    if (isObject(child)) {
      flattenLeaves(child, path, depth + 1, result);
    } else {
      result.push([path, child]);
    }
  }

  return result;
}

export function getSensorReadings(payload: unknown): SensorReading[] {
  const decodedPayload = decodedPayloadFrom(payload);
  if (!decodedPayload) return [];

  return flattenLeaves(decodedPayload)
    .map(([key, value]) => {
      const known = SENSOR_FIELDS[key];
      const valid = sensorValidity(decodedPayload, key);
      return {
        key,
        label: known?.label ?? humanize(key),
        value,
        formattedValue: valid === false ? "Invalid" : formatValue(value),
        unit: valid === false ? null : known?.unit ?? null,
        recognized: Boolean(known),
        valid,
      };
    })
    .sort((left, right) => {
      const leftOrder = SENSOR_FIELD_ORDER.indexOf(left.key);
      const rightOrder = SENSOR_FIELD_ORDER.indexOf(right.key);
      if (leftOrder === -1 && rightOrder === -1) return 0;
      if (leftOrder === -1) return 1;
      if (rightOrder === -1) return -1;
      return leftOrder - rightOrder;
    });
}

export function formatPayloadSummary(payload: unknown, maxFields = 4) {
  const readings = getSensorReadings(payload);
  if (readings.length === 0) return "No decoded payload";

  const ordered = [...readings].sort((left, right) => {
    if (left.valid === false && right.valid !== false) return 1;
    if (left.valid !== false && right.valid === false) return -1;
    return Number(right.recognized) - Number(left.recognized);
  });
  const summary = ordered
    .slice(0, maxFields)
    .map((reading) => `${reading.label}: ${reading.formattedValue}${reading.unit ? ` ${reading.unit}` : ""}`)
    .join(" · ");
  return ordered.length > maxFields ? `${summary} · +${ordered.length - maxFields}` : summary;
}
