"use client";

import Link from "next/link";
import { useState } from "react";
import { deviceHref } from "@/lib/fleet";
import type { AlertResponse } from "@/lib/operations-types";
import { OperationsEmpty, OperationsErrorMessage, OperationsPager, OperationsSummary } from "./OperationsShared";
import { PayloadInspector } from "@/components/dashboard/PayloadInspector";
import { useOperationsResource } from "./useOperationsResource";

export function AlertsExplorer() {
  const [site, setSite] = useState("");
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [uplinkId, setUplinkId] = useState<string | null>(null);
  const { data, error, loading, refresh } = useOperationsResource<AlertResponse>(`/api/alerts?${new URLSearchParams({ site, type, search, page: String(page) })}`);
  return <>
    <OperationsSummary items={[
      { label: "Reporting overdue", value: data?.counts.overdue ?? "—" }, { label: "Sensor issues", value: data?.counts.sensor ?? "—" },
      { label: "Total current issues", value: data ? data.counts.overdue + data.counts.sensor : "—" }, { label: "Checking", value: "Every 30 s" },
    ]} />
    <section className="panel" aria-label="Current field alerts" aria-busy={loading}>
      <div className="toolbar ops-toolbar">
        <label className="ops-field">Search<input className="control" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Device, name, or person" /></label>
        <label className="ops-field">Issue<select className="control" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}><option value="">All issues</option><option value="overdue">Reporting overdue</option><option value="sensor">Invalid sensors</option></select></label>
        <label className="ops-field">Site<select className="control" value={site} onChange={(event) => { setSite(event.target.value); setPage(1); }}><option value="">All sites</option>{data?.sites.map((value) => <option key={value}>{value}</option>)}</select></label>
        <div className="toolbar-spacer" /><button className="button" onClick={refresh} disabled={loading}>{loading ? "Checking…" : "Check now"}</button>
      </div>
      <OperationsErrorMessage error={error} />
      {error && data ? <p className="ops-notice" role="status">Showing the last successful check from {new Date(data.asOf).toLocaleString()}. Current conditions could not be checked; this snapshot is stale.</p> : null}
      {!data ? <OperationsEmpty title={error ? "Alerts unavailable" : "Checking current issues…"} /> : !data.items.length ? <OperationsEmpty title={error ? "No issues at the last successful check" : "No current issues"}>No overdue reporting or explicitly invalid sensors matched this snapshot.</OperationsEmpty> : <div className="table-scroll"><table className="data-table ops-table"><thead><tr><th>Issue</th><th>Field device</th><th>Site</th><th>Evidence</th><th>Inspect</th></tr></thead><tbody>{data.items.map((alert) => <tr key={alert.key}>
        <td><span className={`status-chip ${alert.type === "sensor" ? "ops-fault" : "paused"}`}>{alert.title}</span></td>
        <td><div className="id-cell">{alert.displayName}</div>{alert.uplinkId ? <Link className="ops-link mono" href={deviceHref(alert)}>{alert.deviceId}</Link> : <span className="mono">{alert.deviceId}</span>}<div className="section-meta">{alert.applicationId || "Unspecified application"}</div></td>
        <td>{alert.site || "—"}</td><td className="ops-evidence">{alert.detail}</td><td>{alert.uplinkId ? <button className="button" onClick={() => setUplinkId(alert.uplinkId)}>View uplink</button> : "Awaiting first uplink"}</td>
      </tr>)}</tbody></table></div>}
      {data ? <><OperationsPager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} /><p className="ops-caption">Checked {new Date(data.asOf).toLocaleString()} · Current conditions are evaluated while this page is open. Maintenance devices are excluded.</p></> : null}
    </section>
    {uplinkId ? <PayloadInspector uplinkId={uplinkId} onClose={() => setUplinkId(null)} /> : null}
  </>;
}
