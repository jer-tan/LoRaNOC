import { describe, expect, it } from "vitest";

import {
  buildSensorHistory,
  computeSensorGapThresholdMs,
  createSensorPlot,
  MIN_SENSOR_GAP_MS,
} from "@/lib/sensor-history";
import { sampleWeatherStationDecodedPayload } from "./fixtures/ttn";

const row = (id: string, decodedPayload: unknown, receivedAt = `2026-09-12T08:0${id}:00.000Z`) => ({ id, decodedPayload, receivedAt, fCnt: id });

describe("sensor history extraction", () => {
  it("extracts every numeric sensor with units and excludes metadata", () => {
    const payload = { ...sampleWeatherStationDecodedPayload(), mcp9808: { temperature_c: -3 } };
    const result = buildSensorHistory([row("1", payload)]);
    expect(result.metrics).toHaveLength(18);
    expect(result.metrics).toContainEqual({ key: "mcp9808.temperature_c", label: "CJMCU-9808 Temperature", unit: "°C" });
    expect(result.points[0].values["mpu6050.acceleration_g.y"]).toBe(-0.078);
    expect(result.points[0].values["solar_radiation.irradiance_w_m2"]).toBeNull();
    expect(result.metrics.some((metric) => /valid|payload_version|__status/.test(metric.key))).toBe(false);
  });

  it("keeps gaps for invalid, missing, and nonnumeric readings and preserves zero", () => {
    const result = buildSensorHistory([
      row("1", { valid: { mcp9808: true }, mcp9808: { temperature_c: 0 } }),
      row("2", { valid: { mcp9808: false }, mcp9808: { temperature_c: 99 } }),
      row("3", { temperature: "42", humidity: Infinity, enabled: true }),
      row("4", null),
    ]);
    expect(result.metrics).toEqual([{ key: "mcp9808.temperature_c", label: "CJMCU-9808 Temperature", unit: "°C" }]);
    expect(result.points.map((point) => point.values["mcp9808.temperature_c"] ?? null)).toEqual([0, null, null, null]);
  });

  it("includes unavailable sensors even when every packet omits their measurements", () => {
    const result = buildSensorHistory([row("1", { valid: { sht45: false, mpu6050: false } })]);
    expect(result.metrics).toHaveLength(9);
    expect(Object.values(result.points[0].values)).toEqual(Array(9).fill(null));
  });

  it("supports arbitrary numeric sensors and orders delayed uplinks by receive time", () => {
    const result = buildSensorHistory([
      row("3", { probe: { voltage: 3.3 } }, "2026-09-12T08:01:00Z"),
      row("2", { temperature: 22 }, "2026-09-12T08:02:00Z"),
      row("1", { temperature: 21 }, "2026-09-12T08:01:00Z"),
    ]);
    expect(result.points.map((point) => point.id)).toEqual(["1", "3", "2"]);
    expect(result.metrics).toContainEqual({ key: "probe.voltage", label: "Probe · Voltage", unit: null });
  });

  it("bounds the number of distinct charts across changing payloads", () => {
    const result = buildSensorHistory(Array.from({ length: 100 }, (_, i) => row(String(i + 1), { [`probe_${i}`]: i }, "2026-09-12T00:00:00Z")));
    expect(result.metrics).toHaveLength(64);
    expect(Object.keys(result.points[99].values)).toHaveLength(0);
  });
});

describe("sensor time plots", () => {
  it("spaces samples by elapsed time and breaks lines across missing readings", () => {
    const { points } = buildSensorHistory([
      row("1", { temperature: -3 }, "2026-09-12T08:00:00Z"),
      row("2", { temperature: 0 }, "2026-09-12T08:01:00Z"),
      row("3", {}, "2026-09-12T08:02:00Z"),
      row("4", { temperature: 5 }, "2026-09-12T08:10:00Z"),
    ]);
    const plot = createSensorPlot(points, "temperature");
    [58, 94.8, 131.6, 426].forEach((x, index) => expect(plot.coordinates[index].x).toBeCloseTo(x));
    expect(plot.path.match(/M/g)).toHaveLength(2);
    expect(plot.path.match(/L/g)).toHaveLength(1);
    expect(plot.coordinates[2].y).toBeNull();
    expect(plot.isolated).toEqual([false, false, false, true]);
    expect(plot).toMatchObject({ minimum: -3, maximum: 5, validCount: 3 });
  });

  it("leaves blank unconnected space when silence exceeds the adaptive gap threshold", () => {
    const { points } = buildSensorHistory([
      row("1", { temperature: 20 }, "2026-09-12T08:00:00Z"),
      row("2", { temperature: 21 }, "2026-09-12T08:01:00Z"),
      row("3", { temperature: 22 }, "2026-09-12T08:02:00Z"),
      row("4", { temperature: 26 }, "2026-09-12T09:00:00Z"),
      row("5", { temperature: 24 }, "2026-09-12T10:00:00Z"),
      row("6", { temperature: 25 }, "2026-09-12T10:01:00Z"),
    ]);
    const plot = createSensorPlot(points, "temperature");
    expect(plot.gapThresholdMs).toBe(MIN_SENSOR_GAP_MS);
    expect(plot.path.match(/M/g)).toHaveLength(3);
    expect(plot.path.match(/L/g)).toHaveLength(3);
    expect(plot.isolated).toEqual([false, false, false, true, false, false]);
  });

  it("scales the adaptive gap threshold to 3x the median uplink interval without inflating on solitary outages", () => {
    const tenMinuteStream = buildSensorHistory([
      row("1", { temperature: 20 }, "2026-09-12T08:00:00Z"),
      row("2", { temperature: 21 }, "2026-09-12T08:10:00Z"),
      row("3", { temperature: 22 }, "2026-09-12T08:20:00Z"),
      row("4", { temperature: 23 }, "2026-09-12T08:40:00Z"), // 1 missed packet (20m <= 30m) stays connected
      row("5", { temperature: 24 }, "2026-09-12T09:40:00Z"), // 60m outage (> 30m) breaks
      row("6", { temperature: 25 }, "2026-09-12T09:50:00Z"),
    ]).points;
    const plot = createSensorPlot(tenMinuteStream, "temperature");
    expect(plot.gapThresholdMs).toBe(30 * 60 * 1000);
    expect(plot.path.match(/M/g)).toHaveLength(2);
    expect(plot.path.match(/L/g)).toHaveLength(4);

    const twoDistantPoints = buildSensorHistory([
      row("1", { temperature: 20 }, "2026-09-01T00:00:00Z"),
      row("2", { temperature: 21 }, "2026-09-10T00:00:00Z"),
    ]).points;
    const distantPlot = createSensorPlot(twoDistantPoints, "temperature");
    expect(computeSensorGapThresholdMs(twoDistantPoints)).toBe(MIN_SENSOR_GAP_MS);
    expect(distantPlot.path.match(/L/g)).toBeNull();
    expect(distantPlot.isolated).toEqual([true, true]);
  });

  it("anchors x-axis coordinates to an explicit time window so leading and trailing silence appears blank", () => {
    const { points } = buildSensorHistory([
      row("1", { temperature: 22 }, "2026-09-12T06:00:00Z"),
      row("2", { temperature: 24 }, "2026-09-12T06:02:00Z"),
    ]);
    const plot = createSensorPlot(points, "temperature", {
      since: "2026-09-12T00:00:00Z",
      until: "2026-09-12T12:00:00Z",
    });
    expect(plot.startTime).toBe(Date.parse("2026-09-12T00:00:00Z"));
    expect(plot.endTime).toBe(Date.parse("2026-09-12T12:00:00Z"));
    expect(plot.coordinates[0].x).toBeCloseTo(242);
    expect(plot.coordinates[1].x).toBeGreaterThan(242);
    expect(plot.coordinates[1].x).toBeLessThan(426);
  });

  it("handles empty, constant, and single-point series without invalid coordinates", () => {
    expect(createSensorPlot([], "temperature").path).toBe("");
    const { points } = buildSensorHistory([row("1", { temperature: 0 })]);
    const plot = createSensorPlot(points, "temperature");
    expect(plot.coordinates).toEqual([{ x: 242, y: 88 }]);
    expect(plot.isolated).toEqual([true]);
    expect(plot.path).toBe("M242.00,88.00");
    expect(plot.high).toBeGreaterThan(plot.low);
  });
});
