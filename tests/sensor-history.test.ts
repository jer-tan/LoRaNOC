import { describe, expect, it } from "vitest";

import { buildSensorHistory, createSensorPlot } from "@/lib/sensor-history";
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
    expect(plot).toMatchObject({ minimum: -3, maximum: 5, validCount: 3 });
  });

  it("handles empty, constant, and single-point series without invalid coordinates", () => {
    expect(createSensorPlot([], "temperature").path).toBe("");
    const { points } = buildSensorHistory([row("1", { temperature: 0 })]);
    const plot = createSensorPlot(points, "temperature");
    expect(plot.coordinates).toEqual([{ x: 242, y: 88 }]);
    expect(plot.path).toBe("M242.00,88.00");
    expect(plot.high).toBeGreaterThan(plot.low);
  });
});
