// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { IngestionHealth } from "@/components/operations/IngestionHealth";
import type { IngestionHealthResponse } from "@/lib/data/ingestion-health";

const zero = { accepted: 0, duplicates: 0, invalid: 0, failures: 0 };
function fixture(overrides: Partial<IngestionHealthResponse> = {}): IngestionHealthResponse {
  return {
    asOf: "2026-11-03T12:30:00.000Z", windowStart: "2026-11-02T13:00:00.000Z",
    observationStartedAt: "2026-11-03T11:17:00.000Z", observedFrom: "2026-11-03T11:17:00.000Z",
    totals: { accepted: 2, duplicates: 1, invalid: 0, failures: 0 },
    countersAvailable: true, storageAvailable: true, lastStoredUplinkAt: "2026-11-03T12:28:00.000Z",
    database: { ready: true, checkedAt: "2026-11-03T12:30:00.000Z" },
    hours: Array.from({ length: 24 }, (_, index) => {
      const bucket = new Date(Date.parse("2026-11-02T13:00:00Z") + index * 3_600_000).toISOString();
      return {
        bucket,
        observedFrom: index < 22 ? null : index === 22 ? "2026-11-03T11:17:00.000Z" : bucket,
        counts: index < 22 ? null : index === 22 ? { accepted: 2, duplicates: 1, invalid: 0, failures: 0 } : zero,
      };
    }),
    ...overrides,
  };
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("ingestion health interface", () => {
  it("shows hourly outcomes, actual observation coverage, and independent stored-uplink facts", () => {
    const renderErrors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const html = renderToStaticMarkup(<IngestionHealth initial={fixture()} />);
    expect(html).toContain("Ingestion health");
    expect(html).toContain("24 hourly buckets");
    expect(html).toContain("UTC");
    expect(html).toContain("Last stored uplink");
    expect(html).toContain("2026-11-03T12:28:00.000Z");
    expect(html).toContain("2026-11-03T11:17:00.000Z");
    expect(html).toContain("Not observed");
    expect(html).toContain("Reception storage can fail after an uplink is stored");
    expect(html).toContain("database outage");
    expect(html).toContain('role="img"');
    expect(html).toContain('scope="col"');
    expect(renderErrors).not.toHaveBeenCalled();
    renderErrors.mockRestore();
  });

  it("keeps counters unobserved before instrumentation instead of printing measured zero totals", () => {
    const initial = fixture({ totals: null, observationStartedAt: null, observedFrom: null });
    initial.hours = initial.hours.map((hour) => ({ ...hour, observedFrom: null, counts: null }));
    const html = renderToStaticMarkup(<IngestionHealth initial={initial} />);
    expect(html).toContain("No counters observed yet");
    expect(html).toContain("Not observed");
    expect(html).not.toContain('metric-value mono">0<');
  });

  it("distinguishes database readiness, unavailable counters, and no stored uplinks", () => {
    const html = renderToStaticMarkup(<IngestionHealth initial={fixture({ database: { ready: false, checkedAt: "2026-11-03T12:30:00Z" }, countersAvailable: false, totals: null, storageAvailable: true, lastStoredUplinkAt: null })} />);
    expect(html).toContain("Database readiness check failed");
    expect(html).toContain("Request counters unavailable");
    expect(html).toContain("No stored uplinks");
  });

  it("renders a loading status before the first response", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    render(<IngestionHealth />);
    expect(screen.getByRole("status").textContent).toContain("Loading ingestion health");
  });

  it("retains the last successful snapshot with an explicit stale state when refresh fails", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => fixture() })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ detail: "Health request unavailable." }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<IngestionHealth />);
    await screen.findByText("Database ready");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText("Health request unavailable.");
    expect(screen.getByText(/Showing the last successful check/)).toBeTruthy();
    expect(screen.getByText("Last stored uplink")).toBeTruthy();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/ingestion-health");
  });
});
