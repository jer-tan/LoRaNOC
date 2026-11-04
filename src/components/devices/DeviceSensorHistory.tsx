"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";

import { SensorHistoryChart } from "@/components/devices/SensorHistoryChart";
import { isExpiredSessionResponse } from "@/lib/client-session";
import { formatDateTime } from "@/lib/formatters/time";
import type { DeviceHistoryResponse, SensorPlotWindow } from "@/lib/sensor-history";

const unitLabels: Record<string, string> = {
  "°C": "Temperature", "%": "Humidity", hPa: "Pressure", "W/m²": "Solar radiation",
  "m/s": "Wind · m/s", "km/h": "Wind · km/h", g: "Acceleration", "°/s": "Gyroscope",
};

type TimePreset = "24h" | "7d" | "30d" | "all";

const PRESET_OPTIONS: readonly TimePreset[] = ["24h", "7d", "30d", "all"];
const PRESET_DURATIONS_MS: Record<Exclude<TimePreset, "all">, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};
const PRESET_LABELS: Record<TimePreset, string> = {
  "24h": "24h",
  "7d": "7d",
  "30d": "30d",
  all: "All",
};
const WINDOW_EYEBROWS: Record<TimePreset | "custom", string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  all: "All recorded telemetry",
  custom: "Custom date range",
};

export function DeviceSensorHistory({ deviceId, applicationId }: { deviceId: string; applicationId?: string }) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [preset, setPreset] = useState<TimePreset | "custom">("all");
  const [range, setRange] = useState({ since: "", until: "" });
  const [pinnedSince, setPinnedSince] = useState("");
  const [cursors, setCursors] = useState<string[]>([]);
  const [unit, setUnit] = useState("all");
  const [revision, setRevision] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [result, setResult] = useState<{
    key: string;
    data?: DeviceHistoryResponse;
    timeWindow: SensorPlotWindow;
    error?: string;
  } | null>(null);

  const beforeId = cursors[cursors.length - 1] ?? "";
  const queryKey = `${JSON.stringify([applicationId, deviceId])}|${preset}|${range.since}|${range.until}|${pinnedSince}|${beforeId}`;
  const active = result?.key === queryKey ? result : undefined;
  const data = active?.data;
  const error = active?.error;
  const loading = !data && !error;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      const nowIso = new Date().toISOString();
      const rollingDuration = preset !== "all" && preset !== "custom" ? PRESET_DURATIONS_MS[preset] : null;
      const effectiveSince = rollingDuration !== null
        ? (pinnedSince || new Date(Date.parse(nowIso) - rollingDuration).toISOString())
        : range.since;
      const effectiveUntil = preset === "custom" ? range.until : "";
      const params = new URLSearchParams();
      if (applicationId !== undefined) params.set("applicationId", applicationId);
      if (effectiveSince) params.set("since", effectiveSince);
      if (effectiveUntil) params.set("until", effectiveUntil);
      if (beforeId) params.set("beforeId", beforeId);
      const query = params.toString();
      const url = `/api/devices/${encodeURIComponent(deviceId)}/history${query ? `?${query}` : ""}`;
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (isExpiredSessionResponse(response)) {
          controller.abort();
          window.location.replace("/login");
          return;
        }
        if (!response.ok) throw new Error("Unable to load sensor history");
        const next = await response.json() as DeviceHistoryResponse;
        const plotWindow: SensorPlotWindow = {
          since: effectiveSince || undefined,
          until: effectiveUntil || (rollingDuration !== null ? (next.asOf || nowIso) : undefined),
        };
        if (!controller.signal.aborted) setResult({ key: queryKey, data: next, timeWindow: plotWindow });
      } catch {
        if (!controller.signal.aborted) setResult((previous) => ({
          key: queryKey,
          data: previous?.key === queryKey ? previous.data : undefined,
          timeWindow: previous?.key === queryKey ? previous.timeWindow : {
            since: effectiveSince || undefined,
            until: effectiveUntil || (rollingDuration !== null ? nowIso : undefined),
          },
          error: "Unable to refresh sensor history. Please retry.",
        }));
      } finally {
        if (!controller.signal.aborted && autoRefresh) timer = setTimeout(load, 30_000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [deviceId, applicationId, preset, range.since, range.until, pinnedSince, beforeId, queryKey, revision, autoRefresh]);

  function clearDateInputs() {
    const form = formRef.current;
    if (!form) return;
    const start = form.elements.namedItem("since") as HTMLInputElement | null;
    const end = form.elements.namedItem("until") as HTMLInputElement | null;
    if (start) start.value = "";
    if (end) {
      end.value = "";
      end.setCustomValidity("");
    }
  }

  function selectPreset(nextPreset: TimePreset) {
    clearDateInputs();
    setPreset(nextPreset);
    setRange({ since: "", until: "" });
    setPinnedSince("");
    setCursors([]);
  }

  function applyRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const start = form.elements.namedItem("since") as HTMLInputElement;
    const end = form.elements.namedItem("until") as HTMLInputElement;
    end.setCustomValidity(start.value && end.value && start.value > end.value ? "End must be after start" : "");
    if (!form.reportValidity()) return;
    const since = start.value ? new Date(start.value).toISOString() : "";
    const until = end.value ? new Date(end.value).toISOString() : "";
    setPreset(since || until ? "custom" : "all");
    setRange({ since, until });
    setPinnedSince("");
    setCursors([]);
  }

  const chartWindow = useMemo<SensorPlotWindow | undefined>(() => {
    if (!active || !data) return undefined;
    const since = !data.hasMore ? active.timeWindow.since : undefined;
    const until = cursors.length === 0 ? active.timeWindow.until : undefined;
    return since || until ? { since, until } : undefined;
  }, [active, data, cursors.length]);

  const units = [...new Set(data?.metrics.map((metric) => metric.unit ?? "other") ?? [])];
  const metrics = data?.metrics.filter((metric) => unit === "all" || (metric.unit ?? "other") === unit) ?? [];
  const summaryDates = active?.timeWindow.since && active.timeWindow.until
    ? `${formatDateTime(active.timeWindow.since)} — ${formatDateTime(active.timeWindow.until)}`
    : active?.timeWindow.since
      ? `Since ${formatDateTime(active.timeWindow.since)}`
      : active?.timeWindow.until
        ? `Until ${formatDateTime(active.timeWindow.until)}`
        : data?.firstSeen && data.lastSeen
          ? `${formatDateTime(data.firstSeen)} — ${formatDateTime(data.lastSeen)}`
          : "No recorded uplinks";

  return (
    <section className="sensor-history" aria-labelledby={`${id}-heading`}>
      <div className="section-heading"><h2 className="section-title" id={`${id}-heading`}>Sensor History</h2><div className="section-meta">Combined telemetry across all sessions</div></div>
      <div className="panel">
        <div className="toolbar sensor-history-toolbar">
          <div className="field-group sensor-range-presets" role="group" aria-label="Time window presets">
            <span className="field-label">Window</span>
            <div className="sensor-preset-group">
              {PRESET_OPTIONS.map((option) => (
                <button
                  key={option}
                  className={`button sensor-preset-button${preset === option ? " primary" : ""}`}
                  type="button"
                  aria-pressed={preset === option}
                  onClick={() => selectPreset(option)}
                >
                  {PRESET_LABELS[option]}
                </button>
              ))}
            </div>
          </div>
          <div className="toolbar-spacer" />
          <label className="sensor-history-live"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />Auto-refresh · 30s</label>
          <button className="button" type="button" onClick={() => setRevision((value) => value + 1)}><RefreshCw size={14} />Refresh</button>
        </div>
        <form ref={formRef} className="sensor-history-filters" onSubmit={applyRange} onReset={(event) => { (event.currentTarget.elements.namedItem("until") as HTMLInputElement).setCustomValidity(""); setPreset("all"); setRange({ since: "", until: "" }); setPinnedSince(""); setCursors([]); }}>
          <div className="field-group"><label className="field-label" htmlFor={`${id}-from`}>From</label><input className="control mono" id={`${id}-from`} name="since" type="datetime-local" onChange={(event) => { const end = event.currentTarget.form?.elements.namedItem("until") as HTMLInputElement | null; end?.setCustomValidity(""); }} /></div>
          <div className="field-group"><label className="field-label" htmlFor={`${id}-to`}>To</label><input className="control mono" id={`${id}-to`} name="until" type="datetime-local" onChange={(event) => event.currentTarget.setCustomValidity("")} /></div>
          <button className="button" type="submit">Apply dates</button>
          <button className="button" type="reset">All dates</button>
          <span className="section-meta">Local time</span>
        </form>
        {error ? <div className="sensor-history-message form-error" role="alert">{error}</div> : null}
        {loading ? <div className="sensor-history-message" role="status">Loading sensor history…</div> : null}
        {data ? <>
          <div className="sensor-history-summary">
            <div><span className="eyebrow">{WINDOW_EYEBROWS[preset]}</span><div className="sensor-history-dates mono">{summaryDates}</div></div>
            <div className="sensor-history-count mono">{data.points.length.toLocaleString()}<span>uplinks in view{data.totalUplinks > 0 ? ` / ${data.totalUplinks.toLocaleString()} stored` : ""}</span></div>
          </div>
          <div className="sensor-history-viewbar">
            <div className="field-group"><label className="field-label" htmlFor={`${id}-measurement`}>Measurements</label><select className="control" id={`${id}-measurement`} value={unit} onChange={(event) => setUnit(event.target.value)}><option value="all">All sensors</option>{units.map((value) => <option key={value} value={value}>{unitLabels[value] ?? value}</option>)}{unit !== "all" && !units.includes(unit) ? <option value={unit}>{unitLabels[unit] ?? unit} · no readings</option> : null}</select></div>
            <span className="section-meta">Hover, touch, or use a reading slider to inspect. Blank gaps indicate offline periods or unavailable readings.</span>
          </div>
          {data.points.length === 0 ? <div className="sensor-history-message">{data.totalUplinks > 0 ? "No uplinks in the selected time range." : "Sensor history will appear after the first uplink."}</div> : metrics.length === 0 ? <div className="sensor-history-message">No numeric sensor readings in this view. Try another measurement or time range.</div> : <div className="sensor-history-grid">{metrics.map((metric) => <SensorHistoryChart key={`${preset}-${range.since}-${range.until}-${metric.key}-${beforeId || "latest"}`} metric={metric} points={data.points} timeWindow={chartWindow} />)}</div>}
          <div className="sensor-history-pagination">
            <span className="section-meta">{data.points.length ? `${formatDateTime(data.points[0].receivedAt)} — ${formatDateTime(data.points[data.points.length - 1].receivedAt)}` : "No measurements to plot"}{data.hasMore ? " · More uplinks available" : ""}</span>
            <div className="field-group"><button className="button" type="button" disabled={cursors.length === 0} onClick={() => setCursors((value) => { const next = value.slice(0, -1); if (next.length === 0) setPinnedSince(""); return next; })}>Newer uplinks</button><button className="button" type="button" disabled={!data.hasMore || !data.nextBeforeId} onClick={() => { if (data.nextBeforeId) { if (!pinnedSince && active?.timeWindow.since && preset !== "custom" && preset !== "all") setPinnedSince(active.timeWindow.since); setCursors((value) => [...value, data.nextBeforeId!]); } }}>Earlier uplinks</button></div>
          </div>
        </> : null}
      </div>
    </section>
  );
}
