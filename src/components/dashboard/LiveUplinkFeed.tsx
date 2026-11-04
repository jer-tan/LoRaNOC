"use client";

import { Pause, Play, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { CurrentReadings } from "@/components/dashboard/CurrentReadings";
import { PayloadInspector } from "@/components/dashboard/PayloadInspector";
import { StatsCards } from "@/components/dashboard/StatsCards";
import { UplinkTable } from "@/components/dashboard/UplinkTable";
import { UplinkExportDialog } from "@/components/dashboard/UplinkExportDialog";
import { useDeviceActivityReporter } from "@/components/devices/DeviceActivityStatus";
import type { DeviceSummary, StatsResponse, UplinkListItem, UplinkListResponse } from "@/lib/api-types";
import { isExpiredSessionResponse } from "@/lib/client-session";
import { deviceKey } from "@/lib/fleet";

type Filters = { deviceId: string; search: string; applicationId?: string };

function highestId(items: UplinkListItem[]) {
  return items.reduce((highest, item) => (BigInt(item.id) > BigInt(highest) ? item.id : highest), "0");
}

function mergeNewest(current: UplinkListItem[], incoming: UplinkListItem[]) {
  const rows = new Map(current.map((item) => [item.id, item]));
  incoming.forEach((item) => rows.set(item.id, item));
  return [...rows.values()]
    .sort((left, right) => (BigInt(left.id) > BigInt(right.id) ? -1 : 1))
    .slice(0, 1000);
}

export function LiveUplinkFeed({
  initial,
  initialStats,
  devices,
  initialFilter,
  endpoint,
  lockedDevice,
}: {
  initial: UplinkListResponse;
  initialStats: StatsResponse;
  devices: DeviceSummary[];
  initialFilter: Filters;
  endpoint: string;
  lockedDevice?: string;
}) {
  const [items, setItems] = useState(initial.items);
  const [stats, setStats] = useState(initialStats);
  const [filters, setFilters] = useState<Filters>({ deviceId: lockedDevice ?? initialFilter.deviceId, applicationId: initialFilter.applicationId, search: lockedDevice ? "" : initialFilter.search });
  const [paused, setPaused] = useState(false);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [olderCursor, setOlderCursor] = useState(initial.nextBeforeId);
  const [hasOlder, setHasOlder] = useState(initial.hasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [feedError, setFeedError] = useState("");
  const cursorRef = useRef(highestId(initial.items));
  const activityCursorRef = useRef(highestId(initial.items));
  const filtersRef = useRef(filters);
  const expiredRef = useRef(false);
  const filterRequestRef = useRef<AbortController | null>(null);
  const reportDeviceActivity = useDeviceActivityReporter();

  const reportLatestDeviceActivity = useCallback((pageItems: UplinkListItem[]) => {
    if (!lockedDevice || !reportDeviceActivity || pageItems.length === 0) return;

    const latestRequestAt = pageItems.reduce((latest, item) => (
      new Date(item.serverReceivedAt).getTime() > new Date(latest).getTime()
        ? item.serverReceivedAt
        : latest
    ), pageItems[0].serverReceivedAt);
    reportDeviceActivity(latestRequestAt);
  }, [lockedDevice, reportDeviceActivity]);

  const handleResponse = useCallback(async (response: Response) => {
    if (isExpiredSessionResponse(response)) {
      expiredRef.current = true;
      window.location.replace("/login");
      throw new Error("Unauthorized");
    }
    if (!response.ok) throw new Error("Request failed");
    return response.json() as Promise<UplinkListResponse>;
  }, []);

  const query = useCallback((active: Filters, extra: Record<string, string> = {}) => {
    const params = new URLSearchParams({ limit: "50", ...extra });
    if (active.deviceId) params.set("deviceId", active.deviceId);
    if (active.applicationId !== undefined) params.set("applicationId", active.applicationId);
    if (active.search) params.set("search", active.search);
    return params;
  }, []);

  const loadFilter = useCallback(async (active: Filters) => {
    filterRequestRef.current?.abort();
    const controller = new AbortController();
    filterRequestRef.current = controller;
    setFeedError("");
    try {
      const response = await fetch(`/api/uplinks?${query(active)}`, { cache: "no-store", signal: controller.signal });
      const page = await handleResponse(response);
      if (controller.signal.aborted) return;
      setItems(page.items);
      setOlderCursor(page.nextBeforeId);
      setHasOlder(page.hasMore);
      setNewIds(new Set());
      cursorRef.current = highestId(page.items);
      activityCursorRef.current = cursorRef.current;
      reportLatestDeviceActivity(page.items);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError") && !expiredRef.current) setFeedError("Unable to refresh this feed");
    }
  }, [handleResponse, query, reportLatestDeviceActivity]);

  function updateFilters(next: Filters) {
    filtersRef.current = next;
    setFilters(next);
    const url = new URL(window.location.href);
    if (next.deviceId) url.searchParams.set("device", next.deviceId);
    else url.searchParams.delete("device");
    if (next.applicationId !== undefined) url.searchParams.set("applicationId", next.applicationId);
    else url.searchParams.delete("applicationId");
    if (next.search) url.searchParams.set("q", next.search);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    void loadFilter(next);
  }

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  useEffect(() => {
    if ((paused && !lockedDevice) || expiredRef.current) return;
    let stopped = false;
    let timer = 0;

    async function poll() {
      if (stopped || expiredRef.current) return;
      try {
        let hasMore = true;
        let sawRows = false;
        while (hasMore && !stopped) {
          const activeCursor = paused ? activityCursorRef.current : cursorRef.current;
          const params = query(filtersRef.current, { afterId: activeCursor, limit: "100" });
          const page = await handleResponse(await fetch(`/api/uplinks?${params}`, { cache: "no-store" }));
          if (page.items.length > 0) {
            sawRows = true;
            const ids = page.items.map((item) => item.id);
            reportLatestDeviceActivity(page.items);
            const nextCursor = page.nextAfterId ?? highestId(page.items);
            activityCursorRef.current = nextCursor;
            if (!paused) {
              cursorRef.current = nextCursor;
              setItems((current) => mergeNewest(current, page.items));
              setNewIds((current) => new Set([...current, ...ids]));
              window.setTimeout(() => setNewIds((current) => { const next = new Set(current); ids.forEach((id) => next.delete(id)); return next; }), 4000);
            }
          }
          hasMore = page.hasMore;
        }
        if (sawRows && !paused) {
          const response = await fetch("/api/stats", { cache: "no-store" });
          if (isExpiredSessionResponse(response)) {
            expiredRef.current = true;
            window.location.replace("/login");
            return;
          }
          if (response.ok) setStats(await response.json() as StatsResponse);
        }
        setFeedError("");
      } catch {
        if (!expiredRef.current) setFeedError("Live updates temporarily unavailable; retrying…");
      } finally {
        if (!stopped && !expiredRef.current) timer = window.setTimeout(poll, 1000);
      }
    }

    timer = window.setTimeout(poll, 1000);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [handleResponse, lockedDevice, paused, query, reportLatestDeviceActivity]);

  async function loadOlder() {
    if (!olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await handleResponse(await fetch(`/api/uplinks?${query(filtersRef.current, { beforeId: olderCursor })}`, { cache: "no-store" }));
      setItems((current) => mergeNewest(current, page.items));
      setOlderCursor(page.nextBeforeId);
      setHasOlder(page.hasMore);
    } catch {
      if (!expiredRef.current) setFeedError("Unable to load older messages");
    } finally {
      setLoadingOlder(false);
    }
  }

  const latest = items[0];

  return (
    <>
      {!lockedDevice ? <StatsCards stats={stats} /> : (
        <>
          <div className="section-heading"><div className="section-title">Current Readings</div><div className="section-meta">Latest decoded payload</div></div>
          <CurrentReadings payload={latest?.decodedPayload} />
          <div className="section-heading"><div className="section-title">Live Uplinks</div><div className="section-meta">1 second database polling</div></div>
        </>
      )}
      <section className="panel">
        <div className="toolbar">
          {!lockedDevice ? (
            <>
              <div className="field-group">
                <label className="field-label" htmlFor="device-filter">Device</label>
                <select className="control mono" id="device-filter" value={filters.deviceId ? deviceKey({ deviceId: filters.deviceId, applicationId: filters.applicationId ?? devices.find((device) => device.deviceId === filters.deviceId)?.applicationId ?? null }) : ""} onChange={(event) => {
                  const identity = event.target.value ? JSON.parse(event.target.value) as [string, string] : null;
                  updateFilters({ ...filtersRef.current, deviceId: identity?.[1] ?? "", applicationId: identity?.[0] });
                }}>
                  <option value="">All Devices</option>
                  {devices.map((device) => <option key={deviceKey(device)} value={deviceKey(device)}>{device.deviceId} · {device.applicationId || "Unspecified application"}</option>)}
                </select>
              </div>
              <div className="field-group">
                <Search size={14} className="text-muted" aria-hidden="true" />
                <input className="control search mono" aria-label="Search device ID" placeholder="Search device ID…" value={filters.search} onChange={(event) => updateFilters({ ...filtersRef.current, search: event.target.value })} />
              </div>
            </>
          ) : <div className="field-group"><span className="field-label">Device</span><span className="mono">{lockedDevice}</span></div>}
          <div className="toolbar-spacer" />
          <span className={`status-chip${paused ? " paused" : ""}`}><span className="status-dot" />{paused ? "Paused" : "Live"}</span>
          <UplinkExportDialog filters={filters} />
          <button className="button" type="button" onClick={() => setPaused((value) => !value)}>{paused ? <Play size={14} /> : <Pause size={14} />}{paused ? "Resume Live" : "Pause Live"}</button>
        </div>
        {feedError ? <div className="form-error" role="status" style={{ margin: 10 }}>{feedError}</div> : null}
        <UplinkTable items={items} newIds={newIds} onInspect={setSelectedId} endpoint={endpoint} />
        {hasOlder ? <div className="table-footer"><button className="button" type="button" onClick={loadOlder} disabled={loadingOlder}>{loadingOlder ? "Loading…" : "Load older messages"}</button></div> : null}
      </section>
      {selectedId ? <PayloadInspector uplinkId={selectedId} onClose={() => setSelectedId(null)} /> : null}
    </>
  );
}
