// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FleetExplorer } from "@/components/operations/FleetExplorer";

const response = {
  items: [{ key: '["uhi","roof-01"]', applicationId: "uhi", deviceId: "roof-01", inventory: { id: "registered", displayName: "Roof station", site: "Campus", owner: "", notes: "", expectedIntervalSeconds: 900, allowedMissedIntervals: 2, maintenance: false, registeredAt: "2026-11-03T10:00:00Z", updatedAt: "2026-11-03T10:00:00Z" }, state: "never_seen", lastReceivedAt: null, lastSeen: null, totalUplinks: 0, latestUplinkId: null, latestDecodedPayload: null, onlineWindowSeconds: 1800, overdueAt: null, asOf: "2026-11-03T12:00:00Z", lastRssi: null, lastSnr: null, gatewayId: null }],
  total: 1, page: 1, pageSize: 25, asOf: "2026-11-03T12:00:00Z", counts: { reporting: 0, overdue: 0, never_seen: 1, maintenance: 0 }, sites: ["Campus"],
};

describe("field inventory interface", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(response)));
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("shows a never-seen registered node without fabricating a telemetry link", async () => {
    render(<FleetExplorer canManage={false} />);
    await screen.findByText("Roof station");
    expect(within(screen.getByRole("table")).getByText("Never reported")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "roof-01" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Register device" })).toBeNull();
  });

  it("submits the administrator's device identity and reporting configuration", async () => {
    render(<FleetExplorer canManage />);
    await screen.findByText("Roof station");
    fireEvent.click(screen.getByRole("button", { name: "Register device" }));
    fireEvent.change(screen.getByLabelText("Device ID"), { target: { value: "garden-02" } });
    fireEvent.change(screen.getByLabelText("Application ID"), { target: { value: "uhi" } });
    fireEvent.change(screen.getByLabelText("Expected interval (seconds)"), { target: { value: "900" } });
    fireEvent.change(screen.getByLabelText("Allowed missed intervals"), { target: { value: "2" } });
    fireEvent.submit(screen.getByRole("button", { name: "Save device" }).closest("form")!);
    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls.filter((call) => call[1]?.method === "POST");
      expect(calls).toHaveLength(1);
      expect(JSON.parse(String(calls[0][1]?.body))).toMatchObject({ deviceId: "garden-02", applicationId: "uhi", expectedIntervalSeconds: 900, allowedMissedIntervals: 2 });
    });
  });

  it("edits registered metadata without creating a second device", async () => {
    render(<FleetExplorer canManage />);
    await screen.findByText("Roof station");
    fireEvent.click(screen.getByRole("button", { name: "Edit device" }));
    expect((screen.getByLabelText("Device ID") as HTMLInputElement).readOnly).toBe(true);
    expect((screen.getByLabelText("Application ID") as HTMLInputElement).readOnly).toBe(true);
    fireEvent.change(screen.getByLabelText("Site", { selector: "input" }), { target: { value: "North roof" } });
    fireEvent.submit(screen.getByRole("button", { name: "Save device" }).closest("form")!);
    await waitFor(() => {
      const calls = vi.mocked(fetch).mock.calls.filter((call) => call[1]?.method === "PATCH");
      expect(calls).toHaveLength(1);
      expect(calls[0][0]).toBe("/api/fleet/registered");
      expect(JSON.parse(String(calls[0][1]?.body))).toMatchObject({
        deviceId: "roof-01", applicationId: "uhi", site: "North roof", expectedIntervalSeconds: 900, allowedMissedIntervals: 2,
      });
      expect(vi.mocked(fetch).mock.calls.some((call) => call[1]?.method === "POST")).toBe(false);
    });
  });
});
