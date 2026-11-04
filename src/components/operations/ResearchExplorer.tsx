"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { OperationsEmpty, OperationsErrorMessage, OperationsPager, OperationsSummary } from "@/components/operations/OperationsShared";
import { useOperationsResource } from "@/components/operations/useOperationsResource";
import { deviceHref, deviceKey } from "@/lib/fleet";
import {
  RESEARCH_METRICS,
  researchQueryString,
  validateResearchSelection,
  type ResearchDeviceChoice,
  type ResearchDeviceSummary,
  type ResearchResponse,
  type ResearchSelection,
} from "@/lib/research";

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
const displayNumber = (value: number | null) => value === null ? "—" : number.format(value);
const scopeLabel = (device: { applicationId: string | null; deviceId: string; displayName?: string }) => `${device.displayName && device.displayName !== device.deviceId ? `${device.displayName} (${device.deviceId})` : device.deviceId} · ${device.applicationId || "unspecified application"}`;
const utcTime = (value: string) => new Date(value).toISOString().replace("T", " ").replace(".000Z", " UTC");

export function ResearchExplorer({ devices, initialSelection }: { devices: ResearchDeviceChoice[]; initialSelection?: ResearchSelection }) {
  const [initial] = useState<ResearchSelection>(() => {
    if (initialSelection) return initialSelection;
    const until = new Date();
    return {
      devices: devices.slice(0, 1).map(({ applicationId, deviceId }) => ({ applicationId, deviceId })),
      metric: RESEARCH_METRICS[0].key,
      since: new Date(until.getTime() - 86400000).toISOString(), until: until.toISOString(),
    };
  });
  const [deviceChoices, setDeviceChoices] = useState(() => Array.from({ length: 4 }, (_, index) => initial.devices[index] ? deviceKey(initial.devices[index]) : ""));
  const [metric, setMetric] = useState(initial.metric);
  const [since, setSince] = useState(initial.since.slice(0, 19));
  const [until, setUntil] = useState(initial.until.slice(0, 19));
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState<{ id: number; selection: ResearchSelection } | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const identities = deviceChoices.filter(Boolean).map((choice) => {
        const [applicationId, deviceId] = JSON.parse(choice) as [string, string];
        return { applicationId: applicationId || null, deviceId };
      });
      const selection = validateResearchSelection({ devices: identities, metric, since: `${since}Z`, until: `${until}Z` });
      setSubmitted((previous) => ({ id: (previous?.id ?? 0) + 1, selection }));
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Check the selected devices and dates.");
    }
  }

  if (!devices.length) return <section className="panel"><OperationsEmpty title="No field devices yet">Register a field device or receive its first uplink to begin a comparison.</OperationsEmpty></section>;

  return <div className="ops-stack">
    <form className="panel ops-block" onSubmit={submit}>
      <div className="ops-grid">
        {deviceChoices.map((choice, index) => <label className="ops-field" key={index}>
          <span>Device {index + 1}</span>
          <select className="control" value={choice} onChange={(event) => setDeviceChoices((previous) => previous.map((value, position) => position === index ? event.target.value : value))}>
            <option value="">{index === 0 ? "Choose a device" : "No additional device"}</option>
            {devices.map((device) => <option value={device.key} key={device.key}>{scopeLabel({ ...device, displayName: device.inventory?.displayName })}</option>)}
          </select>
        </label>)}
      </div>
      <div className="ops-toolbar">
        <label className="ops-field"><span>Measurement</span><select className="control" value={metric} onChange={(event) => setMetric(event.target.value)}>{RESEARCH_METRICS.map((measurement) => <option key={measurement.key} value={measurement.key}>{measurement.label} · {measurement.unit}</option>)}</select></label>
        <label className="ops-field"><span>From (UTC)</span><input className="control" type="datetime-local" step="1" required value={since} onChange={(event) => setSince(event.target.value)} /></label>
        <label className="ops-field"><span>Until (UTC)</span><input className="control" type="datetime-local" step="1" required value={until} onChange={(event) => setUntil(event.target.value)} /></label>
        <button className="button primary" type="submit">Compare measurements</button>
      </div>
      <p className="section-meta">Up to four devices · 31 days · 10,000 combined uplinks. The end time is exclusive. Apply changes to update the comparison.</p>
      <OperationsErrorMessage error={error} />
    </form>
    {submitted ? <ResearchResults key={submitted.id} selection={submitted.selection} /> : <section className="panel"><OperationsEmpty title="Choose a shared measurement and period">Compare field sites using hourly means, UTC daily summaries, and validity-aware CSV evidence.</OperationsEmpty></section>}
  </div>;
}

function ResearchResults({ selection }: { selection: ResearchSelection }) {
  const query = researchQueryString(selection);
  const { data, error, loading, refresh } = useOperationsResource<ResearchResponse>(`/api/research?${query}`, undefined, false);
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const exportController = useRef<AbortController | null>(null);
  useEffect(() => () => exportController.current?.abort(), []);

  async function download() {
    const controller = new AbortController();
    exportController.current = controller;
    setExporting(true);
    setExportError("");
    try {
      const response = await fetch(`/api/research/export?${query}`, { cache: "no-store", signal: controller.signal });
      if (response.status === 401) { window.location.replace("/login"); return; }
      if (!response.ok) {
        const problem = await response.json();
        throw new Error(problem.detail || "Unable to export this comparison.");
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `fcri-research-${selection.since.slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (failure) {
      if (!controller.signal.aborted) setExportError(failure instanceof Error ? failure.message : "Unable to export this comparison.");
    } finally {
      if (!controller.signal.aborted) setExporting(false);
    }
  }

  return <section className="ops-stack" aria-label="Submitted comparison" aria-busy={loading}>
    {loading ? <div className="panel ops-block" role="status">Loading the submitted comparison…</div> : null}
    {error ? <div className="panel ops-block"><OperationsErrorMessage error={error} /><button className="button" onClick={refresh}>Retry comparison</button></div> : null}
    {data ? <>
      <div className="section-heading">
        <div><h2 className="section-title">{data.metric.label} · {data.metric.unit}</h2><p className="section-meta mono">{utcTime(data.selection.since)} → {utcTime(data.selection.until)}</p><p className="section-meta">Calculated {utcTime(data.asOf)} · Updates on submission</p></div>
        <button className="button" type="button" disabled={exporting || loading} onClick={() => void download()}>{exporting ? "Preparing CSV…" : "Download CSV"}</button>
      </div>
      <OperationsErrorMessage error={exportError} />
      <OperationsSummary items={[
        { label: "Compared devices", value: data.devices.length },
        { label: "Received uplinks", value: data.sourceCount.toLocaleString() },
        { label: "Usable measurements", value: data.devices.reduce((sum, device) => sum + device.statistics.count, 0).toLocaleString() },
        { label: "Explicitly invalid", value: data.devices.reduce((sum, device) => sum + device.validity.invalid, 0).toLocaleString() },
      ]} />
      <HourlyComparison data={data} />
      <DeviceStatistics data={data} />
      <DailySummaries data={data} />
    </> : null}
  </section>;
}

function HourlyComparison({ data }: { data: ResearchResponse }) {
  const means = data.devices.flatMap((device) => device.hourly.flatMap(({ mean }) => mean === null ? [] : [mean]));
  const minimum = means.length ? Math.min(...means) : 0;
  const maximum = means.length ? Math.max(...means) : 1;
  const padding = (maximum - minimum) * 0.1 || Math.max(Math.abs(maximum) * 0.05, 0.5);
  const domain = { low: minimum - padding, high: maximum + padding, since: Date.parse(data.selection.since), until: Date.parse(data.selection.until) };
  return <section aria-label="Hourly comparison">
    <div className="section-heading"><h3 className="section-title">Hourly means</h3><span className="section-meta">Shared time and value scales · {data.metric.unit} · UTC</span></div>
    <div className="panel sensor-history-grid">{data.devices.map((device) => <HourlyChart key={device.key} device={device} domain={domain} unit={data.metric.unit} />)}</div>
    <p className="section-meta">Gaps mean no usable measurement in that hour. No interpolation is applied. Numerical summaries include measurements whose validity was not supplied; confirmed-valid coverage counts only explicit valid flags.</p>
  </section>;
}

function HourlyChart({ device, domain, unit }: { device: ResearchDeviceSummary; domain: { low: number; high: number; since: number; until: number }; unit: string }) {
  const titleId = useId();
  const [index, setIndex] = useState(device.hourly.length - 1);
  const inspected = device.hourly[index];
  const positions = device.hourly.map((bucket) => ({
    x: 58 + (Math.max(domain.since, Math.min(domain.until, Date.parse(bucket.bucket) + 1800000)) - domain.since) / (domain.until - domain.since) * 368,
    y: bucket.mean === null ? null : 154 - (bucket.mean - domain.low) / (domain.high - domain.low) * 132,
  }));
  const path = positions.map(({ x, y }, position) => y === null ? "" : `${position > 0 && positions[position - 1].y !== null ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).filter(Boolean).join(" ");
  const label = scopeLabel(device);
  return <figure className="sensor-history-chart" aria-labelledby={titleId}>
    <figcaption className="sensor-chart-heading"><span className="section-title" id={titleId}>{label}</span><span className="sensor-chart-value mono">{displayNumber(inspected?.mean ?? null)}<small>{unit}</small></span></figcaption>
    {device.site ? <p className="section-meta">{device.site}</p> : null}
    <svg className="sensor-chart-plot" viewBox="0 0 440 194" role="img" aria-label={`${label}: hourly means in ${unit}. Missing hours break the trace. Use the hourly slider for exact values.`}>
      {[0, 0.5, 1].map((fraction) => <g key={fraction}>
        <line className="sensor-chart-gridline" x1="58" x2="426" y1={22 + fraction * 132} y2={22 + fraction * 132} />
        <text className="sensor-chart-axis" x="50" y={26 + fraction * 132} textAnchor="end">{displayNumber(domain.high - fraction * (domain.high - domain.low))}</text>
      </g>)}
      {path ? <path className="sensor-chart-trace" d={path} /> : <text className="sensor-chart-axis" x="242" y="88" textAnchor="middle">No usable measurements</text>}
      {positions.map(({ x, y }, position) => y !== null && (position === 0 || positions[position - 1].y === null) && (position === positions.length - 1 || positions[position + 1].y === null) ? <circle className="sensor-chart-dot" key={device.hourly[position].bucket} cx={x} cy={y} r="3" /> : null)}
      {positions[index]?.y != null ? <circle className="sensor-chart-dot" cx={positions[index].x} cy={positions[index].y!} r="4" /> : null}
      <text className="sensor-chart-axis" x="58" y="182">{new Date(domain.since).toISOString().slice(5, 16).replace("T", " ")}</text>
      <text className="sensor-chart-axis" x="426" y="182" textAnchor="end">{new Date(domain.until).toISOString().slice(5, 16).replace("T", " ")}</text>
    </svg>
    <div className="sensor-chart-inspection"><span className="mono">{inspected ? utcTime(inspected.bucket) : "No hours"}</span><span>{inspected?.count ?? 0} usable · {inspected?.receivedUplinks ?? 0} uplinks</span></div>
    <input className="sensor-chart-slider" type="range" min="0" max={Math.max(0, device.hourly.length - 1)} value={Math.max(0, index)} disabled={device.hourly.length < 2} aria-label={`Inspect hourly means for ${label}`} aria-valuetext={`${inspected ? utcTime(inspected.bucket) : "No hours"}: ${displayNumber(inspected?.mean ?? null)} ${unit}; ${inspected?.count ?? 0} usable measurements`} onChange={(event) => setIndex(Number(event.target.value))} />
  </figure>;
}

function DeviceStatistics({ data }: { data: ResearchResponse }) {
  return <section aria-label="Device statistics">
    <div className="section-heading"><h3 className="section-title">Device statistics and completeness</h3><span className="section-meta">{data.metric.unit}</span></div>
    <div className="panel table-scroll"><table className="data-table ops-table">
      <thead><tr><th scope="col">Device / application / site</th>{["Uplinks", "Usable", "Min", "Mean", "Max", "Invalid", "Missing", "Validity unspecified", "Confirmed-valid slots"].map((label) => <th className="ops-numeric" scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{data.devices.map((device) => <tr key={device.key}>
        <td><a className="id-cell mono" href={deviceHref(device)}>{device.displayName || device.deviceId}</a>{device.displayName && device.displayName !== device.deviceId ? <div className="section-meta mono">{device.deviceId}</div> : null}<div className="section-meta mono">{device.applicationId || "unspecified application"}</div><div className="section-meta">{device.site || "No site registered"}</div></td>
        {[device.receivedUplinks, device.statistics.count, device.statistics.min, device.statistics.mean, device.statistics.max, device.validity.invalid, device.validity.missing, device.validity.validity_unspecified].map((value, index) => <td className="ops-numeric mono" key={index}>{displayNumber(value)}</td>)}
        <td className="ops-numeric mono">{device.coverage && device.coverage.expectedSlots > 0 ? <>{device.coverage.validSlots} / {device.coverage.expectedSlots}<div className="section-meta">{percent.format(device.coverage.validFraction!)} confirmed valid</div><div className="section-meta">{device.coverage.receivedSlots} slots received · {device.coverage.unspecifiedSlots} unspecified</div><div className="section-meta">From {utcTime(device.coverage.since)}</div></> : <span className="section-meta">{device.coverage ? "Outside registration period" : "No registered interval"}</span>}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="section-meta">Completeness estimates use the current registered interval and only time after registration. Reporting bursts occupy one slot. Historical maintenance and interval changes are unavailable.</p>
  </section>;
}

function DailySummaries({ data }: { data: ResearchResponse }) {
  const [page, setPage] = useState(1);
  const rows = data.devices.flatMap((device) => device.daily.map((day) => ({ device, day })));
  const pageSize = 12;
  return <section aria-label="Daily summaries in UTC">
    <div className="section-heading"><h3 className="section-title">Daily summaries · UTC</h3><span className="section-meta">UTC day boundaries · {data.metric.unit}</span></div>
    <div className="panel">
      <div className="table-scroll"><table className="data-table ops-table">
        <thead><tr><th scope="col">UTC day</th><th scope="col">Device / application</th>{["Uplinks", "Usable", "Min", "Mean", "Max"].map((label) => <th className="ops-numeric" scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.slice((page - 1) * pageSize, page * pageSize).map(({ device, day }) => <tr key={`${device.key}:${day.bucket}`}>
          <td className="mono">{day.bucket}</td><td><span className="mono">{device.displayName || device.deviceId}</span><div className="section-meta mono">{device.applicationId || "unspecified application"}</div></td>
          {[day.receivedUplinks, day.count, day.min, day.mean, day.max].map((value, index) => <td className="ops-numeric mono" key={index}>{displayNumber(value)}</td>)}
        </tr>)}</tbody>
      </table></div>
      {rows.length > pageSize ? <OperationsPager page={page} total={rows.length} pageSize={pageSize} onPage={setPage} /> : null}
    </div>
  </section>;
}
