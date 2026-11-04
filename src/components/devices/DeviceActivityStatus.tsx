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

import { isDeviceOnline } from "@/lib/device-status";

type ReportDeviceActivity = (serverReceivedAt: string) => void;

const DeviceActivityContext = createContext<{ initialNow: number; lastRequestAt: string; onlineWindowSeconds: number; maintenance: boolean } | null>(null);
const DeviceActivityReporterContext = createContext<ReportDeviceActivity | null>(null);

export function DeviceActivityProvider({
  children,
  initialNow,
  initialLastRequestAt,
  onlineWindowSeconds = 300,
  maintenance = false,
}: {
  children: ReactNode;
  initialNow: number;
  initialLastRequestAt: string;
  onlineWindowSeconds?: number;
  maintenance?: boolean;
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
    () => ({ initialNow, lastRequestAt, onlineWindowSeconds, maintenance }),
    [initialNow, lastRequestAt, onlineWindowSeconds, maintenance],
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
  const windowMs = (activity?.onlineWindowSeconds ?? 300) * 1000;
  const maintenance = activity?.maintenance ?? false;
  const online = isDeviceOnline(lastRequestAt, now, windowMs);

  useEffect(() => {
    if (!lastRequestAt) return;

    const receivedAt = new Date(lastRequestAt).getTime();
    if (!Number.isFinite(receivedAt)) return;

    let timer = 0;
    function schedule() {
      const remaining = receivedAt + windowMs - Date.now();
      timer = window.setTimeout(() => {
        setNow(Date.now());
        if (receivedAt + windowMs > Date.now()) schedule();
      }, Math.min(60000, Math.max(0, remaining) + 25));
    }
    schedule();
    return () => window.clearTimeout(timer);
  }, [lastRequestAt, windowMs]);

  return (
    <span
      className={`status-chip${online && !maintenance ? "" : " offline"}`}
      role="status"
      aria-live="polite"
      title={maintenance ? "Expected reporting and alerts are paused" : `${online ? "Uplink received" : "No uplink received"} within the ${windowMs / 1000}-second activity window`}
    >
      <span className="status-dot" aria-hidden="true" />
      {maintenance ? "Maintenance" : online ? "Online" : "Offline"}
    </span>
  );
}
