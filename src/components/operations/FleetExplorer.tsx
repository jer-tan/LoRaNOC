"use client";

import Link from "next/link";
import { useState } from "react";
import type { FleetDevice, FleetResponse, FleetState } from "@/lib/operations-types";
import { deviceHref } from "@/lib/fleet";
import { formatRelativeTime } from "@/lib/formatters/time";
import { InventoryEditor } from "./InventoryEditor";
import { OperationsEmpty, OperationsErrorMessage, OperationsPager, OperationsSummary } from "./OperationsShared";
import { useOperationsResource } from "./useOperationsResource";

const labels: Record<FleetState, string> = { reporting: "Reporting", overdue: "Overdue", never_seen: "Never reported", maintenance: "Maintenance" };

export function FleetExplorer({ canManage }: { canManage: boolean }) {
  const [search, setSearch] = useState("");
  const [site, setSite] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<{ device: FleetDevice | null } | null>(null);
  const params = new URLSearchParams({ search, site, status, page: String(page) });
  const { data, error, loading, refresh } = useOperationsResource<FleetResponse>(`/api/fleet?${params}`);
  const counts = data?.counts;

  // The fleet register leads; semantic status and monospaced evidence reuse the FCRI tokens.
  return <>
    <OperationsSummary items={[
      { label: "Reporting", value: counts?.reporting ?? "—" }, { label: "Overdue", value: counts?.overdue ?? "—" },
      { label: "Never reported", value: counts?.never_seen ?? "—" }, { label: "Maintenance", value: counts?.maintenance ?? "—" },
    ]} />
    <section className="panel" aria-label="Device inventory" aria-busy={loading}>
      <div className="toolbar ops-toolbar">
        <label className="ops-field">Search<input className="control" aria-label="Search field devices" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Device, name, or person" /></label>
        <label className="ops-field">Site<select className="control" value={site} onChange={(event) => { setSite(event.target.value); setPage(1); }}><option value="">All sites</option>{data?.sites.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="ops-field">Status<select className="control" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All states</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div className="toolbar-spacer" /><button className="button" onClick={refresh} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
        {canManage ? <button className="button primary" onClick={() => setEditing({ device: null })}>Register device</button> : null}
      </div>
      <OperationsErrorMessage error={error} />
      {error && data ? <p className="ops-notice" role="status">Showing the last successful check from {new Date(data.asOf).toLocaleString()}. This snapshot is stale.</p> : null}
      {!data ? <OperationsEmpty title={error ? "Device inventory unavailable" : "Loading field devices…"} /> : !data.items.length ? <OperationsEmpty title="No field devices found">Register a node before deployment or wait for its first accepted uplink.</OperationsEmpty> : <div className="table-scroll"><table className="data-table ops-table"><thead><tr><th>Field device</th><th>Site</th><th>Status</th><th>Last received</th><th>Reporting window</th><th>Uplinks</th>{canManage ? <th>Configuration</th> : null}</tr></thead><tbody>{data.items.map((device) => <tr key={device.key}>
        <td><div className="id-cell">{device.inventory?.displayName || device.deviceId}</div>{device.latestUplinkId ? <Link className="ops-link mono" href={deviceHref(device)}>{device.deviceId}</Link> : <span className="mono">{device.deviceId}</span>}<div className="section-meta">{device.applicationId || "Unspecified application"}</div></td>
        <td>{device.inventory?.site || "—"}</td><td><span className={`status-chip ${device.state === "reporting" ? "" : device.state === "overdue" ? "paused" : "offline"}`}>{labels[device.state]}</span></td>
        <td title={device.lastReceivedAt ?? undefined}>{device.lastReceivedAt ? formatRelativeTime(device.lastReceivedAt) : "—"}</td>
        <td className="mono">{device.onlineWindowSeconds.toLocaleString()} s<div className="section-meta">{device.inventory ? `${device.inventory.expectedIntervalSeconds} s × ${device.inventory.allowedMissedIntervals}` : "Default activity window"}</div></td>
        <td className="mono ops-numeric">{device.totalUplinks.toLocaleString()}</td>{canManage ? <td><button className="button" onClick={() => setEditing({ device })}>{device.inventory ? "Edit device" : "Configure"}</button></td> : null}
      </tr>)}</tbody></table></div>}
      {data ? <><OperationsPager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} /><p className="ops-caption">Checked {new Date(data.asOf).toLocaleString()} · Updates every 30 seconds while visible. Counts reflect search and site.</p></> : null}
    </section>
    {editing ? <InventoryEditor device={editing.device} onClose={() => setEditing(null)} onSaved={refresh} /> : null}
  </>;
}
