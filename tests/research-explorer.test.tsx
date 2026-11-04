// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ResearchExplorer } from "@/components/operations/ResearchExplorer";
import { deriveFleetDevice } from "@/lib/fleet";
import { analyzeResearch, type ResearchResponse, type ResearchSelection } from "@/lib/research";

const now = new Date("2026-11-02T02:00:00Z");
const devices = ["weather", "street"].map((applicationId) => deriveFleetDevice({
  applicationId, deviceId: "node-1", inventory: null, lastReceivedAt: now.toISOString(), lastSeen: now.toISOString(),
  totalUplinks: 1, latestUplinkId: "1", latestDecodedPayload: {}, lastRssi: null, lastSnr: null, gatewayId: null,
}, now));
const selection: ResearchSelection = {
  devices: [{ applicationId: "weather", deviceId: "node-1" }], metric: "temperature",
  since: "2026-11-01T23:00:00.000Z", until: "2026-11-02T02:00:00.000Z",
};
function response(input = selection, value = 0) {
  return analyzeResearch(input, [{
    ...input.devices[0], id: "1", receivedAt: input.since, serverReceivedAt: input.since,
    decodedPayload: input.metric === "humidity" ? { humidity: value } : { temperature: value },
  }], [], now);
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const jsonResponse = (data: ResearchResponse) => ({ ok: true, status: 200, json: async () => data });

describe("research submitted selections", () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("queries only on submission and keeps all device choices explicitly scoped", async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(response()));
    vi.stubGlobal("fetch", fetcher);
    render(<ResearchExplorer devices={devices} initialSelection={selection} />);
    expect(fetcher).not.toHaveBeenCalled();
    expect(screen.getAllByRole("option", { name: "node-1 · weather" })).toHaveLength(4);
    expect(screen.getAllByRole("option", { name: "node-1 · street" })).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Compare measurements" }));
    await screen.findByRole("button", { name: "Download CSV" });
    const requested = new URL(fetcher.mock.calls[0][0], "http://localhost");
    expect(requested.searchParams.getAll("device")).toEqual(['["weather","node-1"]']);
    expect(requested.searchParams.get("since")).toBe("2026-11-01T23:00:00.000Z");
    expect(screen.getByRole("slider", { name: "Inspect hourly means for node-1 · weather" })).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("freezes the request range while a researcher edits the draft", async () => {
    const pending = deferred<ReturnType<typeof jsonResponse>>();
    const fetcher = vi.fn().mockReturnValue(pending.promise);
    vi.stubGlobal("fetch", fetcher);
    render(<ResearchExplorer devices={devices} initialSelection={selection} />);
    fireEvent.click(screen.getByRole("button", { name: "Compare measurements" }));
    fireEvent.change(screen.getByLabelText("From (UTC)"), { target: { value: "2026-11-01T22:00:00" } });
    fireEvent.change(screen.getByLabelText("Measurement"), { target: { value: "humidity" } });
    await act(async () => { pending.resolve(jsonResponse(response())); });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Temperature · °C" })).toBeTruthy();
    expect(new URL(fetcher.mock.calls[0][0], "http://localhost").searchParams.get("since")).toBe("2026-11-01T23:00:00.000Z");
  });

  it("aborts an older submission and ignores its late response", async () => {
    const older = deferred<ReturnType<typeof jsonResponse>>(), newer = deferred<ReturnType<typeof jsonResponse>>();
    const fetcher = vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    vi.stubGlobal("fetch", fetcher);
    render(<ResearchExplorer devices={devices} initialSelection={selection} />);
    fireEvent.click(screen.getByRole("button", { name: "Compare measurements" }));
    fireEvent.change(screen.getByLabelText("Measurement"), { target: { value: "humidity" } });
    fireEvent.click(screen.getByRole("button", { name: "Compare measurements" }));
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => { newer.resolve(jsonResponse(response({ ...selection, metric: "humidity" }, 55))); });
    await screen.findByRole("heading", { name: "Humidity · %" });
    await act(async () => { older.resolve(jsonResponse(response())); });
    expect(screen.queryByRole("heading", { name: "Temperature · °C" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Humidity · %" })).toBeTruthy();
  });

  it("exports the successful chart selection while unapplied controls change", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(response())).mockResolvedValueOnce({ ok: true, status: 200, blob: async () => new Blob(["csv"]) });
    vi.stubGlobal("fetch", fetcher);
    const createUrl = vi.fn(() => "blob:research-csv"), revokeUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createUrl, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeUrl, configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ResearchExplorer devices={devices} initialSelection={selection} />);
    fireEvent.click(screen.getByRole("button", { name: "Compare measurements" }));
    await screen.findByRole("button", { name: "Download CSV" });
    fireEvent.change(screen.getByLabelText("Measurement"), { target: { value: "humidity" } });
    fireEvent.change(screen.getByLabelText("From (UTC)"), { target: { value: "2026-11-01T22:00:00" } });
    fireEvent.change(screen.getByLabelText("Device 1"), { target: { value: '["street","node-1"]' } });
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    await waitFor(() => expect(createUrl).toHaveBeenCalledTimes(1));
    const exported = new URL(fetcher.mock.calls[1][0], "http://localhost");
    expect(exported.pathname).toBe("/api/research/export");
    expect(exported.searchParams.get("metric")).toBe("temperature");
    expect(exported.searchParams.get("since")).toBe("2026-11-01T23:00:00.000Z");
    expect(exported.searchParams.getAll("device")).toEqual(['["weather","node-1"]']);
    expect(revokeUrl).toHaveBeenCalledWith("blob:research-csv");
  });

  it("uses shared chart scales and breaks traces at a missing hourly bucket", async () => {
    const both = { ...selection, devices: devices.map(({ applicationId, deviceId }) => ({ applicationId, deviceId })) };
    const result = analyzeResearch(both, devices.flatMap((device, deviceIndex) => [
      { ...device, id: `${deviceIndex}1`, receivedAt: selection.since, serverReceivedAt: selection.since, decodedPayload: { temperature: deviceIndex * 10 } },
      { ...device, id: `${deviceIndex}2`, receivedAt: "2026-11-02T01:00:00Z", serverReceivedAt: "2026-11-02T01:00:00Z", decodedPayload: { temperature: deviceIndex * 10 + 2 } },
    ]), [], now);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(result)));
    const { container } = render(<ResearchExplorer devices={devices} initialSelection={both} />);
    fireEvent.click(screen.getByRole("button", { name: "Compare measurements" }));
    await screen.findAllByRole("slider");
    const charts = container.querySelectorAll("svg");
    expect(charts).toHaveLength(2);
    expect(Array.from(charts[0].querySelectorAll(".sensor-chart-axis")).slice(0, 3).map((node) => node.textContent))
      .toEqual(Array.from(charts[1].querySelectorAll(".sensor-chart-axis")).slice(0, 3).map((node) => node.textContent));
    for (const chart of charts) {
      const path = chart.querySelector(".sensor-chart-trace")?.getAttribute("d");
      expect(path?.match(/M/g)).toHaveLength(2);
      expect(path).not.toContain("L");
    }
  });

  it("shows validation errors without issuing an unsupported comparison", () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    render(<ResearchExplorer devices={devices} initialSelection={selection} />);
    fireEvent.change(screen.getByLabelText("Device 2"), { target: { value: '["weather","node-1"]' } });
    fireEvent.click(screen.getByRole("button", { name: "Compare measurements" }));
    expect(screen.getByRole("alert").textContent).toContain("once");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
