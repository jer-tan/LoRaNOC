import { DEVICE_ONLINE_WINDOW_MS } from "@/lib/device-status";
import { getSensorReadings, SENSOR_FIELDS } from "@/lib/formatters/sensors";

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

export interface SensorPlotWindow {
  since?: string;
  until?: string;
}

export interface DeviceHistoryResponse {
  asOf: string;
  firstSeen: string | null;
  lastSeen: string | null;
  totalUplinks: number;
  metrics: HistoryMetric[];
  points: HistoryPoint[];
  hasMore: boolean;
  nextBeforeId: string | null;
}

export const HISTORY_PAGE_SIZE = 2000;
export const MIN_SENSOR_GAP_MS = DEVICE_ONLINE_WINDOW_MS;
export const ADAPTIVE_GAP_MULTIPLIER = 3;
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

export function computeSensorGapThresholdMs(points: Pick<HistoryPoint, "receivedAt">[]): number {
  const deltas: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const delta = Date.parse(points[i].receivedAt) - Date.parse(points[i - 1].receivedAt);
    if (Number.isFinite(delta) && delta > 0) deltas.push(delta);
  }
  if (deltas.length < 2) return MIN_SENSOR_GAP_MS;
  deltas.sort((a, b) => a - b);
  const median = deltas[Math.floor((deltas.length - 1) / 2)];
  return Math.max(MIN_SENSOR_GAP_MS, median * ADAPTIVE_GAP_MULTIPLIER);
}

// Time-based coordinates preserve irregular transmission intervals. Missing
// readings or silence longer than the adaptive inactivity threshold split the
// trace into unconnected segments instead of implying a reading across outages.
export function createSensorPlot(points: HistoryPoint[], key: string, timeWindow?: SensorPlotWindow) {
  const samples = points.map((point) => point.values[key] ?? null);
  const valid = samples.filter((value): value is number => value !== null && Number.isFinite(value));
  const minimum = valid.length ? Math.min(...valid) : 0;
  const maximum = valid.length ? Math.max(...valid) : 1;
  const padding = (maximum - minimum) * 0.1 || Math.max(Math.abs(maximum) * 0.05, 0.5);
  const low = minimum - padding;
  const high = maximum + padding;
  const times = points.map((point) => Date.parse(point.receivedAt));
  const firstTime = times.length ? times[0] : 0;
  const lastTime = times.length ? times[times.length - 1] : 0;
  const windowSince = timeWindow?.since ? Date.parse(timeWindow.since) : NaN;
  const windowUntil = timeWindow?.until ? Date.parse(timeWindow.until) : NaN;
  const startTime = Number.isFinite(windowSince)
    ? (times.length ? Math.min(windowSince, firstTime) : windowSince)
    : firstTime;
  const endTime = Number.isFinite(windowUntil)
    ? (times.length ? Math.max(windowUntil, lastTime) : windowUntil)
    : lastTime;
  const gapThresholdMs = computeSensorGapThresholdMs(points);
  const coordinates = points.map((_, index) => ({
    x: endTime <= startTime ? 242 : 58 + (times[index] - startTime) / (endTime - startTime) * 368,
    y: samples[index] === null ? null : 154 - (samples[index]! - low) / (high - low) * 132,
  }));
  const connectedToPrevious = (index: number) =>
    index > 0
    && index < coordinates.length
    && coordinates[index].y !== null
    && coordinates[index - 1].y !== null
    && times[index] - times[index - 1] <= gapThresholdMs;
  const segments: string[] = [];
  for (let index = 0; index < coordinates.length; index++) {
    const { x, y } = coordinates[index];
    if (y === null) continue;
    const command = connectedToPrevious(index) ? "L" : "M";
    segments.push(`${command}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  const isolated = coordinates.map(({ y }, index) =>
    y !== null && !connectedToPrevious(index) && !connectedToPrevious(index + 1),
  );
  return {
    coordinates,
    isolated,
    path: segments.join(" "),
    low,
    high,
    minimum,
    maximum,
    validCount: valid.length,
    gapThresholdMs,
    startTime,
    endTime,
  };
}
