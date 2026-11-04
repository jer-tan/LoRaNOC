// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeviceActivityProvider, DeviceOnlineStatus } from "@/components/devices/DeviceActivityStatus";

describe("configured device status expiry", () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  it("continues checking until a long supported reporting window expires", () => {
    vi.useFakeTimers();
    const start = new Date("2026-11-03T12:00:00Z");
    vi.setSystemTime(start);
    const seconds = 604800 * 20;
    render(<DeviceActivityProvider initialNow={start.getTime()} initialLastRequestAt={start.toISOString()} onlineWindowSeconds={seconds}><DeviceOnlineStatus /></DeviceActivityProvider>);
    act(() => vi.advanceTimersByTime(2));
    expect(screen.getByRole("status").textContent).toBe("Online");
    vi.setSystemTime(new Date(start.getTime() + seconds * 1000));
    act(() => vi.advanceTimersByTime(60001));
    expect(screen.getByRole("status").textContent).toBe("Offline");
  });
});
