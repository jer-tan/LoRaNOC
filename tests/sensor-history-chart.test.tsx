import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DeviceSensorHistory } from "@/components/devices/DeviceSensorHistory";
import { SensorHistoryChart } from "@/components/devices/SensorHistoryChart";

const metric = { key: "temperature", label: "Temperature", unit: "°C" };

describe("sensor history interface", () => {
  it("provides session, date, and refresh controls during loading", () => {
    const html = renderToStaticMarkup(<DeviceSensorHistory deviceId="node-1" />);
    expect(html).toContain("Latest session");
    expect(html).toContain('type="datetime-local"');
    expect(html).toContain("Apply dates");
    expect(html).toContain('role="status"');
  });

  it("renders zero as a valid reading with units, frame counter, and keyboard inspection", () => {
    const html = renderToStaticMarkup(<SensorHistoryChart metric={metric} points={[{ id: "1", receivedAt: "2026-09-12T00:00:00Z", fCnt: "42", values: { temperature: 0 } }]} />);
    expect(html).toContain("0<small>°C</small>");
    expect(html).toContain("FCnt 42");
    expect(html).toContain('type="range"');
    expect(html).toContain("Inspect Temperature readings");
    expect(html).toContain("<circle");
  });

  it("shows unavailable measurements without a fabricated trace", () => {
    const html = renderToStaticMarkup(<SensorHistoryChart metric={metric} points={[{ id: "1", receivedAt: "2026-09-12T00:00:00Z", fCnt: "1", values: { temperature: null } }]} />);
    expect(html).toContain("No valid readings in this view");
    expect(html).not.toContain("<path");
  });
});
