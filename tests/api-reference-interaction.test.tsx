// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { apiKey: { list: mocks.list, create: mocks.create, delete: mocks.remove } },
}));

import { ApiKeyManagement } from "@/components/api/ApiKeyManagement";
import { ApiReference } from "@/components/api/ApiReference";
import type { DeviceSummary } from "@/lib/api-types";

function deviceSummary(deviceId: string, applicationId: string | null): DeviceSummary {
  return { deviceId, applicationId, lastSeen: "2026-11-03T12:00:00.000Z", totalUplinks: 1, lastRssi: -82, lastSnr: 7.5, gatewayId: "campus-gateway" };
}

describe("API documentation interactions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.list.mockResolvedValue({ data: { apiKeys: [] }, error: null });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("shows a new key only until dismissed and confirms before revocation", async () => {
    const secret = "loranoc_test_secret";
    mocks.create.mockResolvedValue({ data: { id: "key-1", key: secret, name: "Research script", start: "loranoc_test", expiresAt: "2027-01-01T00:00:00Z" }, error: null });
    mocks.remove.mockResolvedValue({ data: { success: true }, error: null });
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });

    render(<ApiKeyManagement />);
    await screen.findByText("No API keys yet.");
    fireEvent.change(screen.getByLabelText("Key name"), { target: { value: "Research script" } });
    fireEvent.click(screen.getByRole("button", { name: "Create key" }));
    await screen.findByText(secret);
    expect(mocks.create).toHaveBeenCalledWith({ name: "Research script" });
    expect((screen.getByRole("button", { name: "Create key" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Copy key" }));
    await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledWith(secret));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText(secret)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    expect(mocks.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm revoke" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ keyId: "key-1" }));
    await screen.findByText("No API keys yet.");
  });

  it("offers retry when the key list fails without showing an empty-list message", async () => {
    mocks.list.mockResolvedValueOnce({ data: null, error: { message: "unavailable" } })
      .mockResolvedValueOnce({ data: { apiKeys: [] }, error: null });
    render(<ApiKeyManagement />);
    await screen.findByText(/Unable to load API keys/);
    expect(screen.queryByText("No API keys yet.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("No API keys yet.");
  });

  it("loads and selects devices before sending a session-authenticated request", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/api/devices") {
        return { ok: true, status: 200, json: async () => ({ devices: [deviceSummary("node-alpha", "roof-app"), deviceSummary("node-bravo", "plaza-app")] }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ status: { state: "online" } }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });

    render(<ApiReference baseUrl="https://monitor.example" />);
    expect(screen.queryByLabelText(/Find a device/)).toBeNull();
    const alpha = await screen.findByRole("option", { name: "node-alpha · roof-app" }) as HTMLOptionElement;
    const selector = screen.getByLabelText(/Device ID/);
    fireEvent.change(selector, { target: { value: alpha.value } });
    fireEvent.click(screen.getByRole("button", { name: "Copy curl request" }));
    await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining("Authorization: Bearer $LORANOC_API_KEY")));
    expect(clipboard.writeText.mock.calls[0][0]).toContain("/api/devices/node-alpha/readings?applicationId=roof-app&limit=50");
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByText("HTTP 200");
    expect(screen.getByLabelText("Response body").textContent).toContain('"online"');
    expect(fetchMock).toHaveBeenCalledWith("/api/devices/node-alpha/readings?applicationId=roof-app&limit=50", expect.objectContaining({ credentials: "same-origin" }));

    fireEvent.change(selector, { target: { value: (screen.getByRole("option", { name: "node-bravo · plaza-app" }) as HTMLOptionElement).value } });
    expect(screen.getByText("/api/devices/node-bravo/readings?applicationId=plaza-app&limit=50")).toBeTruthy();
  });

  it("selects duplicate device names by application and explicitly scopes unspecified applications", async () => {
    const devices = [deviceSummary("shared-node", "roof-app"), deviceSummary("shared-node", "plaza-app"), deviceSummary("shared-node", null)];
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input), "http://localhost");
      return Response.json(url.pathname === "/api/devices" ? { devices } : { applicationId: url.searchParams.get("applicationId"), deviceId: "shared-node" });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ApiReference baseUrl="https://monitor.example" />);
    const roof = await screen.findByRole("option", { name: "shared-node · roof-app" }) as HTMLOptionElement;
    const plaza = screen.getByRole("option", { name: "shared-node · plaza-app" }) as HTMLOptionElement;
    const unspecified = screen.getByRole("option", { name: "shared-node · Unspecified application" }) as HTMLOptionElement;
    expect(new Set([roof.value, plaza.value, unspecified.value]).size).toBe(3);
    const selector = screen.getByLabelText(/Device ID/);

    for (const [option, applicationId] of [[roof, "roof-app"], [plaza, "plaza-app"], [unspecified, ""]] as const) {
      fireEvent.change(selector, { target: { value: option.value } });
      fireEvent.click(screen.getByRole("button", { name: "Send request" }));
      await screen.findByText("HTTP 200");
      expect(fetchMock).toHaveBeenLastCalledWith(`/api/devices/shared-node/readings?applicationId=${applicationId}&limit=50`, expect.objectContaining({ credentials: "same-origin" }));
      expect(screen.getByLabelText("Response body").textContent).toContain(`"applicationId": "${applicationId}"`);
    }
  });
});
