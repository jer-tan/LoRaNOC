export interface SensorReading {
  key: string;
  label: string;
  value: unknown;
  formattedValue: string;
  unit: string | null;
  recognized: boolean;
}

const SENSOR_FIELDS: Record<string, { label: string; unit: string }> = {
  temperature: { label: "Temperature", unit: "°C" },
  humidity: { label: "Humidity", unit: "%" },
  wind_speed: { label: "Wind Speed", unit: "m/s" },
  solar_radiation: { label: "Solar Radiation", unit: "W/m²" },
  surface_temperature: { label: "Surface Temperature", unit: "°C" },
  globe_temperature: { label: "Globe Temperature", unit: "°C" },
  pressure: { label: "Pressure", unit: "hPa" },
};

function humanize(key: string) {
  return key
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatValue(value: unknown) {
  if (typeof value === "number") {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value);
  }
  if (typeof value === "string" || typeof value === "boolean") return String(value);
  if (value === null) return "null";
  return JSON.stringify(value);
}

export function getSensorReadings(payload: unknown): SensorReading[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];

  return Object.entries(payload).map(([key, value]) => {
    const known = SENSOR_FIELDS[key];
    return {
      key,
      label: known?.label ?? humanize(key),
      value,
      formattedValue: formatValue(value),
      unit: known?.unit ?? null,
      recognized: Boolean(known),
    };
  });
}

export function formatPayloadSummary(payload: unknown, maxFields = 4) {
  const readings = getSensorReadings(payload);
  if (readings.length === 0) return "No decoded payload";

  const ordered = [...readings].sort((a, b) => Number(b.recognized) - Number(a.recognized));
  const summary = ordered
    .slice(0, maxFields)
    .map((reading) => `${reading.label}: ${reading.formattedValue}${reading.unit ? ` ${reading.unit}` : ""}`)
    .join(" · ");
  return ordered.length > maxFields ? `${summary} · +${ordered.length - maxFields}` : summary;
}
