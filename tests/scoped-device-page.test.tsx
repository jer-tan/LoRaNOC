// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OperationsError } from "@/lib/operations-error";

const mocks = vi.hoisted(() => ({ detail: vi.fn(), uplinks: vi.fn(), stats: vi.fn(), devices: vi.fn() }));
vi.mock("@/lib/require-session", () => ({ requireSession: async () => ({ user: { id: "user-1" } }) }));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ BETTER_AUTH_URL: "http://localhost" }) }));
vi.mock("@/lib/data/telemetry", () => ({ getDeviceDetail: mocks.detail, listUplinks: mocks.uplinks, getStats: mocks.stats, listDevices: mocks.devices }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), notFound: () => { throw new Error("NOT_FOUND"); } }));
import DevicePage from "@/app/(monitor)/devices/[deviceId]/page";
import DashboardPage from "@/app/(monitor)/page";

const time = new Date().toISOString();
function uplink(applicationId: string) {
  return { id: applicationId === "app-a" ? "1" : "2", deviceId: "shared-node", applicationId,
    receivedAt: time, serverReceivedAt: time, gatewayId: "gw", fCnt: "1", fPort: 10, rssi: -80, snr: 5,
    frequency: "923200000", spreadingFactor: 7, bandwidth: 125000, dataRate: 5, channel: 0,
    decodedPayload: { temperature: applicationId === "app-a" ? 31.4 : 29.1 } };
}

describe("scoped device navigation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", vi.fn(async (path: string) => path.includes("/share-link?") ? Response.json({ active: false })
      : Response.json({ asOf: time, totalUplinks: 0, metrics: [], points: [], firstSeen: null, lastSeen: null, hasMore: false, nextBeforeId: null })));
    mocks.stats.mockResolvedValue({ totalUplinks: 2, deviceCount: 2, lastUplinkAt: time, recentGateway: "gw" });
    mocks.devices.mockResolvedValue([]);
    mocks.uplinks.mockImplementation(async ({ applicationId }: { applicationId: string }) => ({ items: [uplink(applicationId)], hasMore: false, nextAfterId: "2", nextBeforeId: "1" }));
    mocks.detail.mockImplementation(async (_id: string, applicationId: string) => ({ ...uplink(applicationId),
      devEui: null, lastSeen: time, lastRequestAt: time, statusCheckedAt: time, totalUplinks: 1,
      lastRssi: -80, lastSnr: 5, latestUplinkId: "1", latestDecodedPayload: {}, recentGatewayReceptions: [], dataRateDistribution: [], unclassifiedDataRateUplinks: 0,
    }));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("replaces the feed and current reading when the same device name changes applications", async () => {
    const page = (applicationId: string) => DevicePage({ params: Promise.resolve({ deviceId: "shared-node" }), searchParams: Promise.resolve({ applicationId }) });
    const view = render(await page("app-a"));
    expect(view.container.textContent).toContain("31.4");
    view.rerender(await page("app-b"));
    expect(view.container.textContent).toContain("29.1");
    expect(view.container.textContent).not.toContain("31.4");
  });

  it("gives an ambiguous dashboard bookmark an application-selection path", async () => {
    mocks.uplinks.mockRejectedValue(new OperationsError(409, "ambiguous-device", "Select an application for this device."));
    render(await DashboardPage({ searchParams: Promise.resolve({ device: "shared-node" }) }));
    expect(screen.getByRole("link", { name: "Open devices" }).getAttribute("href")).toBe("/devices");
  });

  it("generates, copies, and revokes a link from the selected application's device page", async () => {
    const endpoint = "/api/devices/shared-node/share-link?applicationId=app-b";
    const url = "https://monitor.example/api/shared/devices/0123456789abcdefghijklmnopqrstuvwxyzABCDEFG";
    const baseFetch = globalThis.fetch;
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === endpoint && init?.method === "POST") return Response.json({ active: true, url }, { status: 201 });
      if (path === endpoint && init?.method === "DELETE") return Response.json({ active: false });
      return baseFetch(path, init);
    });
    vi.stubGlobal("fetch", fetchMock);
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });

    try {
      render(await DevicePage({ params: Promise.resolve({ deviceId: "shared-node" }), searchParams: Promise.resolve({ applicationId: "app-b" }) }));
      const generate = screen.getByRole<HTMLButtonElement>("button", { name: "Generate JSON link" });
      await waitFor(() => expect(generate.disabled).toBe(false));
      fireEvent.click(generate);
      const openJson = await screen.findByRole("link", { name: "Open JSON" });
      expect(openJson.getAttribute("href")).toBe(url);
      fireEvent.click(screen.getByRole("button", { name: "Copy URL" }));
      await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledWith(url));
      fireEvent.click(screen.getByRole("button", { name: "Revoke link" }));
      await screen.findByText("Link revoked.");
      expect(screen.queryByRole("link", { name: "Open JSON" })).toBeNull();
      expect(fetchMock).toHaveBeenCalledWith(endpoint, { method: "POST" });
      expect(fetchMock).toHaveBeenCalledWith(endpoint, { method: "DELETE" });
    } finally {
      if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});
