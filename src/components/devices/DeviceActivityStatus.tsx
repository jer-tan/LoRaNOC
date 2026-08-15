"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { DEVICE_ONLINE_WINDOW_MS, isDeviceOnline } from "@/lib/device-status";

type ReportDeviceActivity = (serverReceivedAt: string) => void;

const DeviceActivityContext = createContext<{ initialNow: number; lastRequestAt: string } | null>(null);
const DeviceActivityReporterContext = createContext<ReportDeviceActivity | null>(null);

export function DeviceActivityProvider({
  children,
  initialNow,
  initialLastRequestAt,
}: {
  children: ReactNode;
  initialNow: number;
  initialLastRequestAt: string;
}) {
  const [lastRequestAt, setLastRequestAt] = useState(initialLastRequestAt);

  const reportDeviceActivity = useCallback<ReportDeviceActivity>((candidate) => {
    const candidateTime = new Date(candidate).getTime();
    if (!Number.isFinite(candidateTime)) return;

    setLastRequestAt((current) => {
      const currentTime = new Date(current).getTime();
      return !Number.isFinite(currentTime) || candidateTime > currentTime ? candidate : current;
    });
  }, []);
  const activity = useMemo(
    () => ({ initialNow, lastRequestAt }),
    [initialNow, lastRequestAt],
  );

  return (
    <DeviceActivityReporterContext.Provider value={reportDeviceActivity}>
      <DeviceActivityContext.Provider value={activity}>
        {children}
      </DeviceActivityContext.Provider>
    </DeviceActivityReporterContext.Provider>
  );
}

export function useDeviceActivityReporter() {
  return useContext(DeviceActivityReporterContext);
}

export function DeviceOnlineStatus() {
  const activity = useContext(DeviceActivityContext);
  const lastRequestAt = activity?.lastRequestAt ?? null;
  const [now, setNow] = useState(activity?.initialNow ?? 0);
  const online = isDeviceOnline(lastRequestAt, now);

  useEffect(() => {
    if (!lastRequestAt) return;

    const receivedAt = new Date(lastRequestAt).getTime();
    if (!Number.isFinite(receivedAt)) return;

    const remaining = receivedAt + DEVICE_ONLINE_WINDOW_MS - Date.now();
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, remaining) + 25);
    return () => window.clearTimeout(timer);
  }, [lastRequestAt]);

  return (
    <span
      className={`status-chip${online ? "" : " offline"}`}
      role="status"
      aria-live="polite"
      title={online ? "Uplink received within the last 5 minutes" : "No uplink received in the last 5 minutes"}
    >
      <span className="status-dot" aria-hidden="true" />
      {online ? "Online" : "Offline"}
    </span>
  );
}
