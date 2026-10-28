// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { apiKey: { list: mocks.list, create: mocks.create, delete: mocks.remove } },
}));

import { ApiKeyManagement } from "@/components/api/ApiKeyManagement";
import { ApiReference } from "@/components/api/ApiReference";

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

  it("loads, searches and selects devices before sending a session-authenticated request", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input), "http://localhost");
      if (url.pathname === "/api/devices") {
        const deviceId = url.searchParams.get("search") ? "node-bravo" : "node-alpha";
        return { ok: true, status: 200, json: async () => ({ devices: [{ deviceId }] }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ status: { state: "online" } }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
    Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });

    render(<ApiReference baseUrl="https://monitor.example" />);
    await screen.findByRole("option", { name: "node-alpha" });
    const selector = screen.getByLabelText(/Device ID/);
    fireEvent.change(selector, { target: { value: "node-alpha" } });
    fireEvent.click(screen.getByRole("button", { name: "Copy curl request" }));
    await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining("Authorization: Bearer $LORANOC_API_KEY")));
    expect(clipboard.writeText.mock.calls[0][0]).toContain("/api/devices/node-alpha/readings?limit=50");
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await screen.findByText("HTTP 200");
    expect(screen.getByLabelText("Response body").textContent).toContain('"online"');
    expect(fetchMock).toHaveBeenCalledWith("/api/devices/node-alpha/readings?limit=50", expect.objectContaining({ credentials: "same-origin" }));

    fireEvent.change(screen.getByLabelText(/Find a device/), { target: { value: "bravo" } });
    await screen.findByRole("option", { name: "node-bravo" });
    fireEvent.change(selector, { target: { value: "node-bravo" } });
    expect(screen.getByText("/api/devices/node-bravo/readings?limit=50")).toBeTruthy();
  });
});
