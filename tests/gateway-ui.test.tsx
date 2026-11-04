// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GatewayExplorer } from "@/components/operations/GatewayExplorer";
import type { GatewayDetailResponse, GatewayListResponse } from "@/lib/data/gateways";

const initial: GatewayListResponse = {
  asOf: "2026-11-03T12:30:00.000Z", windowStart: "2026-11-02T12:30:00.000Z", windowEnd: "2026-11-03T12:30:00.000Z",
  page: 1, pageSize: 25, total: 2, summary: { receptionCount: 40, uplinkCount: 30, deviceCount: 26 },
  items: [
    { key: "id:roof-gateway", gatewayId: "roof-gateway", lastObservedAt: "2026-11-03T12:20:00.000Z", receptionCount: 40, uplinkCount: 30, deviceCount: 26, averageRssi: -81.5, averageSnr: 4.5 },
    { key: "unknown", gatewayId: null, lastObservedAt: "2026-10-01T00:00:00.000Z", receptionCount: 0, uplinkCount: 0, deviceCount: 0, averageRssi: null, averageSnr: null },
  ],
};
const gateway: GatewayDetailResponse = {
  ...initial.items[0], asOf: initial.asOf, windowStart: initial.windowStart, windowEnd: initial.windowEnd,
  hourly: [{ hour: "2026-11-03T12:00:00.000Z", receptionCount: 40, uplinkCount: 30, deviceCount: 26, averageRssi: -81.5, averageSnr: 4.5 }],
  devices: { page: 1, pageSize: 25, total: 26, items: Array.from({ length: 25 }, (_, index) => ({ applicationId: index === 1 ? "other-app" : "roof-app", deviceId: index < 2 ? "same-node" : `node-${index + 1}`, lastObservedAt: "2026-11-03T12:20:00.000Z", receptionCount: 1, uplinkCount: 1, averageRssi: -81.5, averageSnr: 4.5 })) },
};

describe("gateway explorer", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value() { this.setAttribute("open", ""); this.querySelector("button")?.focus(); } });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value() { this.removeAttribute("open"); } });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.startsWith("/api/gateways?") ? initial : url.includes("page=2") ? { ...gateway, devices: { ...gateway.devices, page: 2, items: [{ ...gateway.devices.items[0], deviceId: "node-26", uplinkCount: 5, receptionCount: 15 }] } } : gateway)));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("shows the full 24-hour counts and keeps an idle missing-ID category explicit", async () => {
    render(<GatewayExplorer initial={initial} />);
    expect(screen.getByText("Unknown gateway ID")).toBeTruthy();
    expect(screen.getByText("Missing ID metadata")).toBeTruthy();
    expect(screen.getByText(/2026-11-02 12:30 UTC/)).toBeTruthy();
    expect(screen.getByText(/^2026-11-03 12:30 UTC$/)).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Last observed reception" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/online|offline/i);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it("opens a snapshot-aligned detail, paginates scoped devices, and returns focus on close", async () => {
    render(<GatewayExplorer initial={initial} />);
    const trigger = screen.getByRole("button", { name: "Inspect roof-gateway" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Gateway roof-gateway" });
    expect(await within(dialog).findByRole("heading", { name: "Hourly reception activity (UTC)" })).toBeTruthy();
    const devices = within(dialog).getByRole("region", { name: "Devices heard" });
    const links = within(devices).getAllByRole("link", { name: "same-node" });
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/devices/same-node?applicationId=roof-app", "/devices/same-node?applicationId=other-app"]);
    fireEvent.click(within(devices).getByRole("button", { name: "Next" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining("asOf=2026-11-03T12%3A30%3A00.000Z&page=2"), expect.any(Object)));
    expect(await within(devices).findByRole("link", { name: "node-26" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close gateway details" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("keeps the last successful data visible with an explicit stale notice after a failed refresh", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ detail: "Unable to load gateway traffic." }, { status: 500 }));
    render(<GatewayExplorer initial={initial} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Inspect roof-gateway" })).toBeTruthy();
    expect(screen.getByText(/Showing the last successful gateway snapshot/)).toBeTruthy();
  });
});
