import { getSensorReadings, SENSOR_FIELDS } from "@/lib/formatters/sensors";

export interface DeviceSession {
  id: string;
  identified: boolean;
  firstSeen: string;
  lastSeen: string;
  uplinkCount: number;
}

export interface HistoryMetric {
  key: string;
  label: string;
  unit: string | null;
}

export interface HistoryPoint {
  id: string;
  receivedAt: string;
  fCnt: string | null;
  values: Record<string, number | null>;
}

export interface DeviceHistoryResponse {
  sessions: DeviceSession[];
  hasMoreSessions: boolean;
  selectedSessionId: string | null;
  metrics: HistoryMetric[];
  points: HistoryPoint[];
  hasMore: boolean;
  nextBeforeId: string | null;
}

export const HISTORY_PAGE_SIZE = 2000;
export const SESSION_LIST_SIZE = 100;
const MAX_HISTORY_METRICS = 64;

export function buildSensorHistory(rows: {
  id: string;
  receivedAt: string;
  fCnt: string | null;
  decodedPayload: unknown;
}[]): Pick<DeviceHistoryResponse, "metrics" | "points"> {
  const metrics = new Map<string, HistoryMetric>();
  const points = rows.map((row) => {
    const values: Record<string, number | null> = Object.create(null);
    for (const reading of getSensorReadings(row.decodedPayload)) {
      if (reading.key.endsWith(".__status")) {
        const prefix = reading.key.slice(0, -"__status".length);
        for (const [key, definition] of Object.entries(SENSOR_FIELDS)) {
          if (key.startsWith(prefix) && definition.unit !== null) {
            if (!metrics.has(key) && metrics.size >= MAX_HISTORY_METRICS) continue;
            metrics.set(key, { key, ...definition });
            values[key] = null;
          }
        }
      } else if (typeof reading.value === "number" && Number.isFinite(reading.value)) {
        if (!metrics.has(reading.key) && metrics.size >= MAX_HISTORY_METRICS) continue;
        const definition = SENSOR_FIELDS[reading.key];
        metrics.set(reading.key, {
          key: reading.key,
          label: reading.label,
          unit: definition?.unit ?? reading.unit,
        });
        values[reading.key] = reading.valid === false ? null : reading.value;
      }
    }
    return { id: row.id, receivedAt: row.receivedAt, fCnt: row.fCnt, values };
  });
  points.sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt)
    || (BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0));
  return { metrics: [...metrics.values()], points };
}

// Time-based coordinates preserve irregular transmission intervals. Missing
// readings split the trace instead of implying a measurement between them.
export function createSensorPlot(points: HistoryPoint[], key: string) {
  const samples = points.map((point) => point.values[key] ?? null);
  const valid = samples.filter((value): value is number => value !== null && Number.isFinite(value));
  const minimum = valid.length ? Math.min(...valid) : 0;
  const maximum = valid.length ? Math.max(...valid) : 1;
  const padding = (maximum - minimum) * 0.1 || Math.max(Math.abs(maximum) * 0.05, 0.5);
  const low = minimum - padding;
  const high = maximum + padding;
  const firstTime = points.length ? Date.parse(points[0].receivedAt) : 0;
  const lastTime = points.length ? Date.parse(points[points.length - 1].receivedAt) : 0;
  const coordinates = points.map((point, index) => ({
    x: lastTime === firstTime ? 242 : 58 + (Date.parse(point.receivedAt) - firstTime) / (lastTime - firstTime) * 368,
    y: samples[index] === null ? null : 154 - (samples[index]! - low) / (high - low) * 132,
  }));
  let previousValid = false;
  const path = coordinates.map(({ x, y }) => {
    if (y === null) { previousValid = false; return ""; }
    const command = previousValid ? "L" : "M";
    previousValid = true;
    return `${command}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");
  return { coordinates, path, low, high, minimum, maximum, validCount: valid.length };
}
