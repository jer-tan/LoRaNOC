// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeviceSensorHistory } from "@/components/devices/DeviceSensorHistory";
import { SensorHistoryChart } from "@/components/devices/SensorHistoryChart";

const metric = { key: "temperature", label: "Temperature", unit: "°C" };

describe("sensor history interface", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("provides time-window presets, date filters, and refresh controls without a session selector", () => {
    const html = renderToStaticMarkup(<DeviceSensorHistory deviceId="node-1" />);
    expect(html).not.toContain("Latest session");
    expect(html).toContain("Combined telemetry across all sessions");
    for (const preset of ["24h", "7d", "30d", "All"]) {
      expect(html).toContain(`>${preset}</button>`);
    }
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

  it("renders isolated readings separated by offline gaps as unconnected dots", () => {
    const html = renderToStaticMarkup(
      <SensorHistoryChart
        metric={metric}
        points={[
          { id: "1", receivedAt: "2026-09-12T08:00:00Z", fCnt: "10", values: { temperature: 22 } },
          { id: "2", receivedAt: "2026-09-12T10:00:00Z", fCnt: "0", values: { temperature: 25 } },
        ]}
      />,
    );
    const traceMatch = html.match(/<path class="sensor-chart-trace" d="([^"]+)"/);
    expect(traceMatch?.[1]).not.toContain("L");
    expect(html.match(/r="3"/g)).toHaveLength(2);
  });

  it("shows unavailable measurements without a fabricated trace", () => {
    const html = renderToStaticMarkup(<SensorHistoryChart metric={metric} points={[{ id: "1", receivedAt: "2026-09-12T00:00:00Z", fCnt: "1", values: { temperature: null } }]} />);
    expect(html).toContain("No valid readings in this view");
    expect(html).not.toContain("<path");
  });

  it("loads combined history and switches between rolling presets and all telemetry", async () => {
    const urls: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      urls.push(String(input));
      return {
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: async () => ({
          asOf: "2026-09-12T12:00:00.000Z",
          firstSeen: "2026-09-10T08:00:00.000Z",
          lastSeen: "2026-09-12T11:58:00.000Z",
          totalUplinks: 120,
          metrics: [metric],
          points: [
            { id: "1", receivedAt: "2026-09-12T11:57:00.000Z", fCnt: "99", values: { temperature: 24.5 } },
            { id: "2", receivedAt: "2026-09-12T11:58:00.000Z", fCnt: "0", values: { temperature: 24.8 } },
          ],
          hasMore: false,
          nextBeforeId: null,
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<DeviceSensorHistory deviceId="node-1" />);
    await screen.findByText("All recorded telemetry");
    expect(urls[0]).toBe("/api/devices/node-1/history");
    expect(screen.getByText(/\/ 120 stored/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "24h" }));
    await screen.findByText("Last 24 hours");
    await waitFor(() => expect(urls).toHaveLength(2));
    expect(urls[1]).toMatch(/^\/api\/devices\/node-1\/history\?since=/);
    expect(urls[1]).not.toContain("sessionId");
  });
});
