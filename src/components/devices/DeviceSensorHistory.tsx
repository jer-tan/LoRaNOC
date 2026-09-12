"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";

import { SensorHistoryChart } from "@/components/devices/SensorHistoryChart";
import { isExpiredSessionResponse } from "@/lib/client-session";
import { formatDateTime } from "@/lib/formatters/time";
import type { DeviceHistoryResponse } from "@/lib/sensor-history";

const unitLabels: Record<string, string> = {
  "°C": "Temperature", "%": "Humidity", hPa: "Pressure", "W/m²": "Solar radiation",
  "m/s": "Wind · m/s", "km/h": "Wind · km/h", g: "Acceleration", "°/s": "Gyroscope",
};

export function DeviceSensorHistory({ deviceId }: { deviceId: string }) {
  const id = useId();
  const [sessionId, setSessionId] = useState("");
  const [range, setRange] = useState({ since: "", until: "" });
  const [cursors, setCursors] = useState<string[]>([]);
  const [unit, setUnit] = useState("all");
  const [revision, setRevision] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [result, setResult] = useState<{ url: string; data?: DeviceHistoryResponse; error?: string } | null>(null);
  const params = new URLSearchParams();
  if (sessionId) params.set("sessionId", sessionId);
  if (range.since) params.set("since", range.since);
  if (range.until) params.set("until", range.until);
  if (cursors.length) params.set("beforeId", cursors[cursors.length - 1]);
  const url = `/api/devices/${encodeURIComponent(deviceId)}/history?${params}`;
  const data = result?.url === url ? result.data : undefined;
  const error = result?.url === url ? result.error : undefined;
  const loading = !data && !error;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (isExpiredSessionResponse(response)) {
          controller.abort();
          window.location.replace("/login");
          return;
        }
        if (!response.ok) throw new Error("Unable to load sensor history");
        const next = await response.json() as DeviceHistoryResponse;
        if (!controller.signal.aborted) setResult({ url, data: next });
      } catch {
        if (!controller.signal.aborted) setResult((previous) => ({
          url, data: previous?.url === url ? previous.data : undefined,
          error: "Unable to refresh sensor history. Please retry.",
        }));
      } finally {
        if (!controller.signal.aborted && autoRefresh) timer = setTimeout(load, 30_000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [url, revision, autoRefresh]);

  function applyRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const start = form.elements.namedItem("since") as HTMLInputElement;
    const end = form.elements.namedItem("until") as HTMLInputElement;
    end.setCustomValidity(start.value && end.value && start.value > end.value ? "End must be after start" : "");
    if (!form.reportValidity()) return;
    setRange({
      since: start.value ? new Date(start.value).toISOString() : "",
      until: end.value ? new Date(end.value).toISOString() : "",
    });
    setCursors([]);
  }

  const session = data?.sessions.find((item) => item.id === data.selectedSessionId);
  const units = [...new Set(data?.metrics.map((metric) => metric.unit ?? "other") ?? [])];
  const metrics = data?.metrics.filter((metric) => unit === "all" || (metric.unit ?? "other") === unit) ?? [];

  return (
    <section className="sensor-history" aria-labelledby={`${id}-heading`}>
      <div className="section-heading"><h2 className="section-title" id={`${id}-heading`}>Sensor History</h2><div className="section-meta">Measurements by LoRaWAN session</div></div>
      <div className="panel">
        <div className="toolbar sensor-history-toolbar">
          <div className="field-group sensor-session-field">
            <label className="field-label" htmlFor={`${id}-session`}>Session</label>
            <select className="control" id={`${id}-session`} value={sessionId} onChange={(event) => { setSessionId(event.target.value); setCursors([]); }}>
              <option value="">Latest session</option>
              {(result?.data?.sessions ?? []).map((item) => <option key={item.id} value={item.id}>{item.identified ? `Session ${item.id.slice(0, 8)}` : "Session unknown"} · {formatDateTime(item.firstSeen)} · {item.uplinkCount.toLocaleString()} uplinks</option>)}
            </select>
          </div>
          <div className="toolbar-spacer" />
          <label className="sensor-history-live"><input type="checkbox" checked={autoRefresh} onChange={(event) => setAutoRefresh(event.target.checked)} />Auto-refresh · 30s</label>
          <button className="button" type="button" onClick={() => setRevision((value) => value + 1)}><RefreshCw size={14} />Refresh</button>
        </div>
        <form className="sensor-history-filters" onSubmit={applyRange} onReset={(event) => { (event.currentTarget.elements.namedItem("until") as HTMLInputElement).setCustomValidity(""); setRange({ since: "", until: "" }); setCursors([]); }}>
          <div className="field-group"><label className="field-label" htmlFor={`${id}-from`}>From</label><input className="control mono" id={`${id}-from`} name="since" type="datetime-local" onChange={(event) => { const end = event.currentTarget.form?.elements.namedItem("until") as HTMLInputElement | null; end?.setCustomValidity(""); }} /></div>
          <div className="field-group"><label className="field-label" htmlFor={`${id}-to`}>To</label><input className="control mono" id={`${id}-to`} name="until" type="datetime-local" onChange={(event) => event.currentTarget.setCustomValidity("")} /></div>
          <button className="button" type="submit">Apply dates</button>
          <button className="button" type="reset">All dates</button>
          <span className="section-meta">Local time</span>
        </form>
        {error ? <div className="sensor-history-message form-error" role="alert">{error}</div> : null}
        {loading ? <div className="sensor-history-message" role="status">Loading sessions and sensor readings…</div> : null}
        {data ? <>
          <div className="sensor-session-summary">
            <div><span className="eyebrow">{session?.identified ? `Session ${session.id.slice(0, 8)}` : "Session unknown"}</span><div className="sensor-session-dates mono">{session ? `${formatDateTime(session.firstSeen)} — ${formatDateTime(session.lastSeen)}` : "No recorded sessions"}</div></div>
            <div className="sensor-session-count mono">{data.points.length.toLocaleString()}<span>uplinks in view{session ? ` / ${session.uplinkCount.toLocaleString()} in session` : ""}</span></div>
          </div>
          {session && !session.identified ? <p className="sensor-history-note">These uplinks have no session identifier. They may span multiple LoRaWAN sessions.</p> : null}
          {data.hasMoreSessions ? <p className="sensor-history-note">Showing the 100 most recently observed sessions.</p> : null}
          <div className="sensor-history-viewbar">
            <div className="field-group"><label className="field-label" htmlFor={`${id}-measurement`}>Measurements</label><select className="control" id={`${id}-measurement`} value={unit} onChange={(event) => setUnit(event.target.value)}><option value="all">All sensors</option>{units.map((value) => <option key={value} value={value}>{unitLabels[value] ?? value}</option>)}{unit !== "all" && !units.includes(unit) ? <option value={unit}>{unitLabels[unit] ?? unit} · no readings</option> : null}</select></div>
            <span className="section-meta">Hover, touch, or use a reading slider to inspect. Gaps indicate unavailable readings.</span>
          </div>
          {data.points.length === 0 ? <div className="sensor-history-message">{data.sessions.length ? "No uplinks in this session for the selected dates." : "Sensor history will appear after the first uplink."}</div> : metrics.length === 0 ? <div className="sensor-history-message">No numeric sensor readings in this view. Try another measurement, session, or date range.</div> : <div className="sensor-history-grid">{metrics.map((metric) => <SensorHistoryChart key={`${data.selectedSessionId}-${metric.key}-${cursors.at(-1) ?? "latest"}`} metric={metric} points={data.points} />)}</div>}
          <div className="sensor-history-pagination">
            <span className="section-meta">{data.points.length ? `${formatDateTime(data.points[0].receivedAt)} — ${formatDateTime(data.points[data.points.length - 1].receivedAt)}` : "No measurements to plot"}{data.hasMore ? " · More uplinks available" : ""}</span>
            <div className="field-group"><button className="button" type="button" disabled={cursors.length === 0} onClick={() => setCursors((value) => value.slice(0, -1))}>Newer uplinks</button><button className="button" type="button" disabled={!data.hasMore || !data.nextBeforeId} onClick={() => { if (data.nextBeforeId && data.selectedSessionId) { setSessionId(data.selectedSessionId); setCursors((value) => [...value, data.nextBeforeId!]); } }}>Earlier uplinks</button></div>
          </div>
        </> : null}
      </div>
    </section>
  );
}
