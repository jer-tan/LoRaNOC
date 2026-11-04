"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

import type { GatewayDetailResponse, GatewayHourlyActivity, GatewayListResponse, GatewaySummary } from "@/lib/data/gateways";
import { formatExactTime, formatRelativeTime } from "@/lib/formatters/time";
import { OperationsEmpty, OperationsErrorMessage, OperationsPager, OperationsSummary } from "./OperationsShared";
import { useOperationsResource } from "./useOperationsResource";

function gatewayLabel(gateway: Pick<GatewaySummary, "gatewayId">) { return gateway.gatewayId ?? "Unknown gateway ID"; }
function radio(value: number | null, unit: string) { return value === null ? "—" : `${value.toFixed(1)} ${unit}`; }
function utc(value: string) { return `${value.slice(0, 16).replace("T", " ")} UTC`; }

function TrafficWindow({ start, end }: { start: string; end: string }) {
  return <p className="ops-caption"><strong>Trailing 24 hours</strong> · <time dateTime={start}>{utc(start)}</time> to <time dateTime={end}>{utc(end)}</time>. End time excluded.</p>;
}

function HourlyReceptions({ hourly }: { hourly: GatewayHourlyActivity[] }) {
  const maximum = Math.max(0, ...hourly.map((hour) => hour.receptionCount));
  const plotWidth = 620;
  const slot = plotWidth / Math.max(1, hourly.length);
  return <>
    <svg className="ops-chart" viewBox="0 0 700 170" role="img" aria-label="Gateway reception counts per UTC hour" style={{ width: "100%", height: 170 }}>
      <text x="42" y="18" textAnchor="end" fill="var(--signal-muted)" fontSize="11">{maximum.toLocaleString()}</text>
      <text x="42" y="136" textAnchor="end" fill="var(--signal-muted)" fontSize="11">0</text>
      <line x1="50" y1="132" x2="670" y2="132" stroke="var(--trace-line)" />
      {hourly.map((hour, index) => {
        const height = maximum === 0 ? 0 : hour.receptionCount / maximum * 112;
        return <rect key={hour.hour} x={50 + slot * index + 2} y={132 - height} width={Math.max(1, slot - 4)} height={height} rx="1" fill="var(--packet-green)"><title>{utc(hour.hour)} · {hour.receptionCount} receptions</title></rect>;
      })}
      {hourly.length > 0 ? <><text x="50" y="156" fill="var(--signal-muted)" fontSize="11">{hourly[0].hour.slice(5, 16).replace("T", " ")}</text><text x="670" y="156" textAnchor="end" fill="var(--signal-muted)" fontSize="11">{hourly.at(-1)!.hour.slice(5, 16).replace("T", " ")}</text></> : null}
    </svg>
    {maximum === 0 ? <p className="section-meta">No receptions in this 24-hour window.</p> : null}
    <details className="ops-block"><summary>Hourly counts and signal averages</summary><div className="table-scroll"><table className="data-table ops-table" style={{ minWidth: 650 }}>
      <thead><tr><th>Hour (UTC)</th><th className="ops-numeric">Receptions</th><th className="ops-numeric">Distinct uplinks</th><th className="ops-numeric">Device identities</th><th className="ops-numeric">Avg RSSI</th><th className="ops-numeric">Avg SNR</th></tr></thead>
      <tbody>{hourly.map((hour) => <tr key={hour.hour}><td className="mono">{hour.hour.slice(5, 16).replace("T", " ")}</td><td className="mono ops-numeric">{hour.receptionCount.toLocaleString()}</td><td className="mono ops-numeric">{hour.uplinkCount.toLocaleString()}</td><td className="mono ops-numeric">{hour.deviceCount.toLocaleString()}</td><td className="mono ops-numeric">{radio(hour.averageRssi, "dBm")}</td><td className="mono ops-numeric">{radio(hour.averageSnr, "dB")}</td></tr>)}</tbody>
    </table></div></details>
    <p className="ops-caption">UTC hour buckets. The first and last buckets include only the portion inside the selected window. Missing signal values have no numerical average.</p>
  </>;
}

function GatewayDetails({ selected, onClose }: { selected: { gateway: GatewaySummary; asOf: string }; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ asOf: selected.asOf, page: String(page), pageSize: "25" });
  const { data, error, loading, refresh } = useOperationsResource<GatewayDetailResponse>(`/api/gateways/${encodeURIComponent(selected.gateway.key)}?${params}`, undefined, false);
  const label = gatewayLabel(selected.gateway);

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => { element?.close(); document.body.style.overflow = previousOverflow; opener?.focus(); };
  }, []);

  return <dialog ref={dialog} className="account-drawer ops-gateway-drawer" aria-label={`Gateway ${label}`} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="account-drawer-form">
      <header className="drawer-header"><div className="drawer-header-copy"><h2 className="drawer-title mono">{label}</h2><div className="drawer-subtitle">Gateway reception evidence</div></div><button type="button" className="button" onClick={onClose} aria-label="Close gateway details">Close</button></header>
      <div className="drawer-body" aria-busy={loading}>
        <OperationsErrorMessage error={error} />
        {error ? <><p className="ops-caption">{data ? `Showing the last successful detail snapshot: ${utc(data.asOf)}.` : "Gateway details could not be loaded."}</p><button type="button" className="button" onClick={refresh} disabled={loading}>Retry details</button></> : null}
        {!data ? <OperationsEmpty title={error ? "Gateway details unavailable" : "Loading gateway evidence…"} /> : <>
          {data.gatewayId === null ? <p className="ops-notice">Missing gateway IDs share this category. These receptions cannot be assigned to one named physical gateway.</p> : null}
          <p className="ops-caption">Last observed reception: <time dateTime={data.lastObservedAt} title={formatExactTime(data.lastObservedAt)}>{formatRelativeTime(data.lastObservedAt, Date.parse(data.asOf))}</time>. Reception evidence reflects observed traffic.</p>
          <TrafficWindow start={data.windowStart} end={data.windowEnd} />
          <OperationsSummary items={[
            { label: "Receptions", value: data.receptionCount.toLocaleString() }, { label: "Distinct uplinks", value: data.uplinkCount.toLocaleString() },
            { label: "Device identities", value: data.deviceCount.toLocaleString() }, { label: "Avg RSSI / SNR", value: <span className="compact">{radio(data.averageRssi, "dBm")} / {radio(data.averageSnr, "dB")}</span> },
          ]} />
          <section className="ops-block" aria-labelledby="gateway-hourly-heading"><div className="section-heading"><h3 id="gateway-hourly-heading" className="section-title">Hourly reception activity (UTC)</h3></div><HourlyReceptions hourly={data.hourly} /></section>
          <section className="ops-block" aria-label="Devices heard"><div className="section-heading"><h3 className="section-title">Devices heard</h3><span className="section-meta">Application + device identity</span></div>
            {data.devices.items.length === 0 ? <OperationsEmpty title="No devices heard in this window">The last observed reception is outside the selected 24 hours.</OperationsEmpty> : <div className="table-scroll"><table className="data-table ops-table" style={{ minWidth: 690 }}>
              <thead><tr><th>Device / application</th><th>Last observed reception</th><th className="ops-numeric">Receptions</th><th className="ops-numeric">Uplinks</th><th className="ops-numeric">Avg RSSI</th><th className="ops-numeric">Avg SNR</th></tr></thead>
              <tbody>{data.devices.items.map((device) => <tr key={JSON.stringify([device.applicationId, device.deviceId])}><td><Link className="ops-link mono" href={`/devices/${encodeURIComponent(device.deviceId)}?${new URLSearchParams({ applicationId: device.applicationId ?? "" })}`}>{device.deviceId}</Link><div className="section-meta mono">{device.applicationId ?? "Unspecified application"}</div></td><td title={formatExactTime(device.lastObservedAt)}>{formatRelativeTime(device.lastObservedAt, Date.parse(data.asOf))}</td><td className="mono ops-numeric">{device.receptionCount.toLocaleString()}</td><td className="mono ops-numeric">{device.uplinkCount.toLocaleString()}</td><td className="mono ops-numeric">{radio(device.averageRssi, "dBm")}</td><td className="mono ops-numeric">{radio(device.averageSnr, "dB")}</td></tr>)}</tbody>
            </table></div>}
            <OperationsPager page={data.devices.page} total={data.devices.total} pageSize={data.devices.pageSize} onPage={setPage} />
          </section>
          <p className="ops-caption">Snapshot {utc(data.asOf)}. Close and select a gateway again to use the latest overview snapshot.</p>
        </>}
      </div>
    </div>
  </dialog>;
}

export function GatewayExplorer({ initial }: { initial?: GatewayListResponse }) {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<{ gateway: GatewaySummary; asOf: string } | null>(null);
  const params = new URLSearchParams({ search, page: String(page), pageSize: "25" });
  const { data, error, loading, refresh } = useOperationsResource<GatewayListResponse>(`/api/gateways?${params}`, initial);
  const close = useCallback(() => setSelected(null), []);

  function applySearch(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setSearch(draft.trim()); setPage(1); }

  return <>
    <OperationsSummary items={[
      { label: "Gateway ID groups", value: data?.total.toLocaleString() ?? "—" }, { label: "Receptions · 24h", value: data?.summary.receptionCount.toLocaleString() ?? "—" },
      { label: "Distinct uplinks · 24h", value: data?.summary.uplinkCount.toLocaleString() ?? "—" }, { label: "Device identities · 24h", value: data?.summary.deviceCount.toLocaleString() ?? "—" },
    ]} />
    <section className="panel" aria-label="Gateway traffic overview" aria-busy={loading}>
      <form className="toolbar ops-toolbar" onSubmit={applySearch}>
        <label className="ops-field">Gateway ID<input className="control mono" value={draft} maxLength={255} onChange={(event) => setDraft(event.target.value)} placeholder="Search gateway IDs" /></label>
        <button type="submit" className="button">Search</button><div className="toolbar-spacer" /><button type="button" className="button" onClick={refresh} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </form>
      <OperationsErrorMessage error={error} />
      {error && data ? <p className="ops-caption" role="status">Showing the last successful gateway snapshot: {utc(data.asOf)}.</p> : null}
      {data ? <TrafficWindow start={data.windowStart} end={data.windowEnd} /> : null}
      {!data ? <OperationsEmpty title={error ? "Gateway traffic unavailable" : "Loading gateway receptions…"} /> : data.items.length === 0 ? <OperationsEmpty title="No gateway receptions found">Gateway IDs appear after an accepted uplink includes reception metadata. Try another search if filters are active.</OperationsEmpty> : <div className="table-scroll"><table className="data-table ops-table" style={{ minWidth: 1030 }}>
        <thead><tr><th>Gateway ID</th><th>Last observed reception</th><th className="ops-numeric">Device identities</th><th className="ops-numeric">Distinct uplinks</th><th className="ops-numeric">Receptions</th><th className="ops-numeric">Avg RSSI</th><th className="ops-numeric">Avg SNR</th></tr></thead>
        <tbody>{data.items.map((gateway) => <tr key={gateway.key}>
          <td><button type="button" className="ops-link mono" aria-label={`Inspect ${gatewayLabel(gateway)}`} onClick={() => setSelected({ gateway, asOf: data.asOf })}>{gatewayLabel(gateway)}</button>{gateway.gatewayId === null ? <div className="section-meta">Missing ID metadata</div> : null}</td>
          <td title={formatExactTime(gateway.lastObservedAt)}>{formatRelativeTime(gateway.lastObservedAt, Date.parse(data.asOf))}</td>
          <td className="mono ops-numeric">{gateway.deviceCount.toLocaleString()}</td><td className="mono ops-numeric">{gateway.uplinkCount.toLocaleString()}</td><td className="mono ops-numeric">{gateway.receptionCount.toLocaleString()}</td><td className="mono ops-numeric">{radio(gateway.averageRssi, "dBm")}</td><td className="mono ops-numeric">{radio(gateway.averageSnr, "dB")}</td>
        </tr>)}</tbody>
      </table></div>}
      {data ? <><OperationsPager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} /><p className="ops-caption">Checked {utc(data.asOf)} · Updates every 30 seconds while visible. Counts cover all matching gateway IDs; missing IDs share one unknown category. Previously observed IDs remain visible during quiet periods.</p></> : null}
    </section>
    {selected ? <GatewayDetails key={selected.gateway.key} selected={selected} onClose={close} /> : null}
  </>;
}
