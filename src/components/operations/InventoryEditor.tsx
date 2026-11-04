"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { FleetDevice } from "@/lib/operations-types";
import { OperationsErrorMessage } from "./OperationsShared";

// Intent: configure a field node; the focused form follows the existing quiet FCRI drawer.
// Hierarchy: identity, cadence, then site context; native dialog owns focus and keyboard behavior.
export function InventoryEditor({ device, onClose, onSaved }: { device: FleetDevice | null; onClose: () => void; onSaved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const metadata = device?.inventory;
  const [expectedInterval, setExpectedInterval] = useState(metadata?.expectedIntervalSeconds ?? 60);
  const [missedIntervals, setMissedIntervals] = useState(metadata?.allowedMissedIntervals ?? 5);
  const reportingWindow = expectedInterval * missedIntervals;
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    return () => { element?.close(); if (previous instanceof HTMLElement) previous.focus(); };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    const input = {
      deviceId: String(form.get("deviceId") ?? ""), applicationId: String(form.get("applicationId") ?? ""),
      displayName: String(form.get("displayName") ?? ""), site: String(form.get("site") ?? ""),
      owner: String(form.get("owner") ?? ""), notes: String(form.get("notes") ?? ""),
      expectedIntervalSeconds: Number(form.get("expectedIntervalSeconds")),
      allowedMissedIntervals: Number(form.get("allowedMissedIntervals")), maintenance: form.get("maintenance") === "on",
    };
    try {
      const response = await fetch(metadata ? `/api/fleet/${metadata.id}` : "/api/fleet", {
        method: metadata ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
      });
      if (response.status === 401) { window.location.replace("/login"); return; }
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail || "Unable to save device.");
      onSaved(); onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save device."); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="ops-dialog" aria-labelledby="inventory-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="drawer-header"><div className="drawer-header-copy"><h2 id="inventory-title" className="drawer-title">{metadata ? "Edit field device" : "Register field device"}</h2><p className="drawer-subtitle">Reporting expectations and deployment context</p></div><button className="icon-button" type="button" aria-label="Close device form" onClick={onClose} disabled={busy}>×</button></div>
    <form className="drawer-body ops-stack" onSubmit={save}>
      <OperationsErrorMessage error={error} />
      <label className="ops-field" htmlFor="inventory-device">Device ID<input className="control mono" id="inventory-device" name="deviceId" required maxLength={255} defaultValue={device?.deviceId ?? ""} readOnly={Boolean(device)} /></label>
      <label className="ops-field" htmlFor="inventory-app">Application ID<input className="control mono" id="inventory-app" name="applicationId" aria-describedby="inventory-app-help" maxLength={255} defaultValue={device?.applicationId ?? ""} readOnly={Boolean(device)} /></label>
      <p className="section-meta" id="inventory-app-help">Leave empty only when the application is unspecified.</p>
      <label className="ops-field" htmlFor="inventory-name">Display name<input className="control" id="inventory-name" name="displayName" maxLength={128} defaultValue={metadata?.displayName ?? ""} /></label>
      <div className="ops-grid">
        <label className="ops-field" htmlFor="inventory-interval">Expected interval (seconds)<input className="control mono" id="inventory-interval" name="expectedIntervalSeconds" type="number" min={10} max={604800} required value={expectedInterval} onChange={(event) => setExpectedInterval(Number(event.target.value))} /></label>
        <label className="ops-field" htmlFor="inventory-missed">Allowed missed intervals<input className="control mono" id="inventory-missed" name="allowedMissedIntervals" type="number" min={1} max={20} required value={missedIntervals} onChange={(event) => setMissedIntervals(Number(event.target.value))} /></label>
      </div>
      <p className="section-meta" aria-live="polite">{reportingWindow > 0 && Number.isFinite(reportingWindow) ? `Reporting becomes overdue after ${reportingWindow.toLocaleString()} seconds.` : "Enter a reporting interval and allowed missed intervals."}</p>
      <label className="ops-field" htmlFor="inventory-site">Site<input className="control" id="inventory-site" name="site" maxLength={128} defaultValue={metadata?.site ?? ""} /></label>
      <label className="ops-field" htmlFor="inventory-owner">Responsible person<input className="control" id="inventory-owner" name="owner" maxLength={128} defaultValue={metadata?.owner ?? ""} /></label>
      <label className="ops-field" htmlFor="inventory-notes">Field notes<textarea className="control" id="inventory-notes" name="notes" maxLength={2000} rows={4} defaultValue={metadata?.notes ?? ""} /></label>
      <label className="ops-inline"><input type="checkbox" name="maintenance" defaultChecked={metadata?.maintenance ?? false} />Under maintenance — pause expected reporting and alerts</label>
      <div className="ops-inline"><button className="button primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save device"}</button><button className="button" type="button" onClick={onClose} disabled={busy}>Cancel</button></div>
    </form>
  </dialog>;
}
