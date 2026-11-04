"use client";

import { Download, LoaderCircle, X } from "lucide-react";
import { useRef, useState } from "react";

import { isExpiredSessionResponse } from "@/lib/client-session";
import {
  MAX_UPLINK_EXPORT_ROWS,
  UPLINK_EXPORT_DURATION_OPTIONS,
} from "@/lib/uplink-export";

type ExportMode = "duration" | "count";
type FeedFilters = { deviceId: string; search: string; applicationId?: string };

function filenameFrom(response: Response) {
  const disposition = response.headers.get("content-disposition") ?? "";
  return /filename="([^"]+)"/.exec(disposition)?.[1] ?? "loranoc-uplinks.json";
}

export function UplinkExportDialog({ filters }: { filters: FeedFilters }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<ExportMode>("duration");
  const [durationHours, setDurationHours] = useState(24);
  const [count, setCount] = useState("1000");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  function open() {
    setError("");
    dialogRef.current?.showModal();
  }

  function close() {
    if (!exporting) dialogRef.current?.close();
  }

  async function downloadExport(event: React.FormEvent) {
    event.preventDefault();
    setExporting(true);
    setError("");

    const params = new URLSearchParams({ mode });
    if (mode === "duration") params.set("durationHours", durationHours.toString());
    else params.set("count", count);
    if (filters.deviceId) params.set("deviceId", filters.deviceId);
    if (filters.applicationId !== undefined) params.set("applicationId", filters.applicationId);
    if (filters.search) params.set("search", filters.search);

    try {
      const response = await fetch(`/api/uplink-exports?${params}`, { cache: "no-store" });
      if (isExpiredSessionResponse(response)) {
        window.location.replace("/login");
        return;
      }
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { detail?: string } | null;
        throw new Error(body?.detail ?? "Unable to generate this export.");
      }

      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filenameFrom(response);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      dialogRef.current?.close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to generate this export.");
    } finally {
      setExporting(false);
    }
  }

  const scopeDescription = filters.deviceId
    ? `Device ${filters.deviceId}`
    : filters.search
      ? `Device IDs matching “${filters.search}”`
      : "All devices";
  const countValue = Number(count);

  return (
    <>
      <button className="button" type="button" onClick={open} aria-haspopup="dialog" aria-controls="uplink-export-dialog">
        <Download size={14} />Export JSON
      </button>
      <dialog className="export-dialog" id="uplink-export-dialog" ref={dialogRef} onCancel={(event) => { if (exporting) event.preventDefault(); }}>
        <form className="export-form" onSubmit={downloadExport}>
          <header className="export-header">
            <div><div className="eyebrow">Field data archive</div><h2>Export uplinks</h2><p>Download normalized telemetry as a JSON array.</p></div>
            <button className="icon-button" type="button" onClick={close} disabled={exporting} aria-label="Close export dialog"><X size={18} /></button>
          </header>

          <div className="export-body">
            <fieldset className="export-scope">
              <legend className="field-label">Select range</legend>
              <div className="export-scope-grid">
                <label className="export-scope-card">
                  <input type="radio" name="export-mode" value="duration" checked={mode === "duration"} onChange={() => setMode("duration")} />
                  <span><strong>Recent duration</strong><small>Use a rolling time window</small></span>
                </label>
                <label className="export-scope-card">
                  <input type="radio" name="export-mode" value="count" checked={mode === "count"} onChange={() => setMode("count")} />
                  <span><strong>Latest records</strong><small>Choose an exact sample size</small></span>
                </label>
              </div>
            </fieldset>

            <div className="export-value-field">
              <label className="field-label" htmlFor={mode === "duration" ? "export-duration" : "export-count"}>{mode === "duration" ? "Duration" : "Number of records"}</label>
              {mode === "duration" ? (
                <select className="control mono" id="export-duration" value={durationHours} onChange={(event) => setDurationHours(Number(event.target.value))}>
                  {UPLINK_EXPORT_DURATION_OPTIONS.map((option) => <option key={option.hours} value={option.hours}>{option.label}</option>)}
                </select>
              ) : (
                <input className="control mono" id="export-count" type="number" min={1} max={MAX_UPLINK_EXPORT_ROWS} step={1} required value={count} onChange={(event) => setCount(event.target.value)} />
              )}
              <span className="form-hint">Maximum {new Intl.NumberFormat().format(MAX_UPLINK_EXPORT_ROWS)} records per file.</span>
            </div>

            <div className="export-filter-summary">
              <span className="field-label">Current feed filters</span>
              <strong className="mono">{scopeDescription}</strong>
              {filters.deviceId && filters.search ? <span className="mono">Search: {filters.search}</span> : null}
            </div>

            {error ? <div className="form-error export-error" role="alert">{error}</div> : null}
          </div>

          <footer className="export-footer">
            <button className="button" type="button" onClick={close} disabled={exporting}>Cancel</button>
            <button className="button primary" type="submit" disabled={exporting || (mode === "count" && (!Number.isInteger(countValue) || countValue < 1 || countValue > MAX_UPLINK_EXPORT_ROWS))}>
              {exporting ? <LoaderCircle className="animate-spin" size={14} /> : <Download size={14} />}
              {exporting ? "Preparing…" : "Download JSON"}
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
