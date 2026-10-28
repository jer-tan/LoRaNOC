import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  requireAdmin: vi.fn(),
  listUplinks: vi.fn(),
  listDevices: vi.fn(),
  getStats: vi.fn(),
  getDeviceDetail: vi.fn(),
}));

vi.mock("@/lib/require-session", () => ({ requireSession: mocks.requireSession, requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/data/telemetry", () => ({
  listUplinks: mocks.listUplinks,
  listDevices: mocks.listDevices,
  getStats: mocks.getStats,
  getDeviceDetail: mocks.getDeviceDetail,
}));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ BETTER_AUTH_URL: "http://localhost:3000" }) }));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, notFound: () => { throw new Error("NOT_FOUND"); } };
});

import DashboardPage from "@/app/(monitor)/page";
import AccountsPage from "@/app/(monitor)/accounts/page";
import ApiDocsPage from "@/app/(monitor)/api-docs/page";
import DevicePage from "@/app/(monitor)/devices/[deviceId]/page";
import DevicesPage from "@/app/(monitor)/devices/page";

const emptyPage = { items: [], hasMore: false, nextAfterId: null, nextBeforeId: null };
const stats = { totalUplinks: 0, deviceCount: 0, lastUplinkAt: null, recentGateway: null };

describe("server page authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listUplinks.mockResolvedValue(emptyPage);
    mocks.listDevices.mockResolvedValue([]);
    mocks.getStats.mockResolvedValue(stats);
    mocks.requireAdmin.mockResolvedValue({ user: { id: "admin-1", role: "admin" } });
  });

  it("does not query dashboard telemetry when the page session is rejected", async () => {
    mocks.requireSession.mockRejectedValueOnce(new Error("REDIRECT:/login"));
    await expect(DashboardPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT:/login");
    expect(mocks.listUplinks).not.toHaveBeenCalled();
  });

  it("does not query devices when the page session is rejected", async () => {
    mocks.requireSession.mockRejectedValueOnce(new Error("REDIRECT:/login"));
    await expect(DevicesPage()).rejects.toThrow("REDIRECT:/login");
    expect(mocks.listDevices).not.toHaveBeenCalled();
  });

  it("requires a session to view the API documentation", async () => {
    mocks.requireSession.mockRejectedValueOnce(new Error("REDIRECT:/login"));
    await expect(ApiDocsPage()).rejects.toThrow("REDIRECT:/login");
    mocks.requireSession.mockResolvedValueOnce({ user: { id: "user-1" } });
    expect(await ApiDocsPage()).toBeTruthy();
  });

  it("renders dashboard and device pages for an authenticated Better Auth user", async () => {
    mocks.requireSession.mockResolvedValue({ user: { id: "user-1" } });
    mocks.getDeviceDetail.mockResolvedValue({
      deviceId: "node-1", applicationId: "app", devEui: null, lastSeen: new Date().toISOString(), totalUplinks: 1,
      lastRequestAt: new Date().toISOString(), statusCheckedAt: new Date().toISOString(),
      lastRssi: -82, lastSnr: 7.5, gatewayId: "gateway-1", latestDecodedPayload: {}, latestUplinkId: "1", recentGatewayReceptions: [],
      dataRateDistribution: [], unclassifiedDataRateUplinks: 0,
    });
    expect(await DashboardPage({ searchParams: Promise.resolve({}) })).toBeTruthy();
    expect(await DevicesPage()).toBeTruthy();
    expect(await DevicePage({ params: Promise.resolve({ deviceId: "node-1" }) })).toBeTruthy();
  });

  it("gates the account management page with the administrator check", async () => {
    mocks.requireAdmin.mockRejectedValueOnce(new Error("REDIRECT:/login"));
    await expect(AccountsPage()).rejects.toThrow("REDIRECT:/login");

    mocks.requireAdmin.mockRejectedValueOnce(new Error("REDIRECT:/"));
    await expect(AccountsPage()).rejects.toThrow("REDIRECT:/");

    mocks.requireAdmin.mockResolvedValueOnce({ user: { id: "admin-1", role: "admin" } });
    expect(await AccountsPage()).toBeTruthy();
  });
});
