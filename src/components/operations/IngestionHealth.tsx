"use client";

import type { IngestionCounters, IngestionHealthResponse } from "@/lib/data/ingestion-health";
import { OperationsEmpty, OperationsErrorMessage, OperationsHeading, OperationsSummary } from "@/components/operations/OperationsShared";
import { useOperationsResource } from "@/components/operations/useOperationsResource";

const outcomes = [
  { key: "accepted", label: "New deliveries", color: "var(--packet-green)" },
  { key: "duplicates", label: "Duplicate deliveries", color: "var(--signal-muted)" },
  { key: "invalid", label: "Invalid payloads", color: "var(--airtime-amber)" },
  { key: "failures", label: "Storage failures", color: "var(--fault-red)" },
] as const;

function utcTime(value: string) {
  return `${new Date(value).toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "")} UTC`;
}

function total(counts: IngestionCounters | null) {
  return counts ? counts.accepted + counts.duplicates + counts.invalid + counts.failures : 0;
}

function HourlyOutcomes({ data }: { data: IngestionHealthResponse }) {
  const maximum = Math.max(1, ...data.hours.map((hour) => total(hour.counts)));
  return (
    <>
      <div className="ops-inline ops-block" aria-label="Outcome legend">
        {outcomes.map((outcome) => <span key={outcome.key}><span aria-hidden="true" style={{ color: outcome.color }}>● </span>{outcome.label}</span>)}
      </div>
      <div className="table-scroll ops-chart">
        <svg role="img" aria-labelledby="ingestion-chart-title ingestion-chart-description" viewBox="0 0 640 190" style={{ display: "block", width: "100%", minWidth: 640 }}>
          <title id="ingestion-chart-title">Hourly webhook outcomes</title>
          <desc id="ingestion-chart-description">24 UTC hourly buckets. Stacked bars show new, duplicate, invalid, and failed deliveries. Dashes mark unobserved hours. Exact counts and observation coverage appear in the hourly table.</desc>
          {[0, maximum].map((value) => <g key={value}>
            <line x1="36" x2="628" y1={150 - value / maximum * 130} y2={150 - value / maximum * 130} stroke="var(--trace-line)" />
            <text x="30" y={154 - value / maximum * 130} textAnchor="end" fill="var(--signal-muted)" fontSize="12">{value.toLocaleString()}</text>
          </g>)}
          {data.hours.map((hour, index) => {
            const x = 40 + index * 24.5;
            let height = 0;
            return <g key={hour.bucket}>
              <title>{`${utcTime(hour.bucket)}: ${hour.counts ? outcomes.map((outcome) => `${outcome.label}: ${hour.counts![outcome.key]}`).join(", ") : "Not observed"}`}</title>
              {hour.counts ? outcomes.map((outcome) => {
                const barHeight = hour.counts![outcome.key] / maximum * 130;
                height += barHeight;
                return <rect key={outcome.key} x={x} y={150 - height} width="16" height={barHeight} fill={outcome.color} />;
              }) : <text x={x + 8} y="150" textAnchor="middle" fill="var(--signal-muted)" fontSize="12">—</text>}
              {[0, 6, 12, 18, 23].includes(index) && <text x={x + 8} y="174" textAnchor="middle" fill="var(--signal-muted)" fontSize="12">{hour.bucket.slice(11, 16)}</text>}
            </g>;
          })}
        </svg>
      </div>
    </>
  );
}

export function IngestionHealth({ initial }: { initial?: IngestionHealthResponse }) {
  const { data, error, loading, refresh } = useOperationsResource<IngestionHealthResponse>("/api/ingestion-health", initial);
  return (
    <>
      <OperationsHeading title="Ingestion health" description="Check webhook delivery outcomes and telemetry storage independently.">
        <button className="button" onClick={refresh} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </OperationsHeading>
      <OperationsErrorMessage error={error} />
      {error && data && <p className="ops-notice" role="status">Showing the last successful check from {utcTime(data.asOf)}. This snapshot is stale.</p>}
      {!data && loading && <p className="ops-notice" role="status">Loading ingestion health…</p>}
      {!data && !loading && <OperationsEmpty title="Ingestion health unavailable">Refresh to try the diagnostic checks again.</OperationsEmpty>}
      {data && <>
        <OperationsSummary items={outcomes.map((outcome) => ({ label: outcome.label, value: data.totals?.[outcome.key].toLocaleString() ?? "—" }))} />
        <p className="section-meta ops-notice">24 hourly buckets · UTC · {utcTime(data.windowStart)} to {utcTime(data.asOf)}. The current hour is partial.</p>
        {!data.database.ready && <OperationsErrorMessage error="Database readiness check failed. Some diagnostic evidence may be unavailable." />}
        {!data.countersAvailable && <OperationsErrorMessage error="Request counters unavailable. Refresh to check again." />}
        <div className="ops-grid">
          <section className="panel" aria-labelledby="ingestion-hourly-heading">
            <div className="ops-toolbar"><h2 className="section-title" id="ingestion-hourly-heading">Hourly delivery outcomes</h2><span className="section-meta">UTC</span></div>
            {data.countersAvailable && !data.observationStartedAt && <OperationsEmpty title="No counters observed yet">Counters begin with the first authenticated request after installation.</OperationsEmpty>}
            <HourlyOutcomes data={data} />
            <p className="section-meta ops-block">Unobserved hours have no bars. The first observed hour may have partial coverage.</p>
          </section>
          <section className="panel" aria-labelledby="ingestion-storage-heading">
            <div className="ops-toolbar"><h2 className="section-title" id="ingestion-storage-heading">Storage and observation</h2></div>
            <div className="ops-block ops-stack">
              <span className={`status-chip${data.database.ready ? "" : " paused"}`}><span className="status-dot" />{data.database.ready ? "Database ready" : "Database unavailable"}</span>
              <dl className="ops-stack">
                <div><dt className="section-meta">Last stored uplink</dt><dd className="mono" style={{ margin: 0, overflowWrap: "anywhere" }}>{!data.storageAvailable ? "Unavailable" : data.lastStoredUplinkAt ? <time dateTime={data.lastStoredUplinkAt}>{utcTime(data.lastStoredUplinkAt)}</time> : "No stored uplinks"}</dd></div>
                <div><dt className="section-meta">Counter observation started</dt><dd className="mono" style={{ margin: 0, overflowWrap: "anywhere" }}>{data.observationStartedAt ? <time dateTime={data.observationStartedAt}>{utcTime(data.observationStartedAt)}</time> : data.countersAvailable ? "Not observed" : "Unavailable"}</dd></div>
                <div><dt className="section-meta">Observed portion of this window</dt><dd className="mono" style={{ margin: 0, overflowWrap: "anywhere" }}>{data.observedFrom ? <time dateTime={data.observedFrom}>{utcTime(data.observedFrom)}</time> : data.countersAvailable ? "Not observed" : "Unavailable"}</dd></div>
                <div><dt className="section-meta">Checked at</dt><dd className="mono" style={{ margin: 0, overflowWrap: "anywhere" }}><time dateTime={data.asOf}>{utcTime(data.asOf)}</time></dd></div>
              </dl>
              <p className="section-meta">Request outcomes do not equal unique stored uplinks. Reception storage can fail after an uplink is stored.</p>
            </div>
          </section>
        </div>
        <details className="panel ops-block">
          <summary className="section-title">Hourly counters and observation coverage</summary>
          <div className="table-scroll">
            <table className="data-table">
              <caption className="section-meta">UTC hours; coverage begins at the actual first observation. A dash means not observed or unavailable.</caption>
              <thead><tr><th scope="col">Hour (UTC)</th><th scope="col">Observed from (UTC)</th>{outcomes.map((outcome) => <th scope="col" key={outcome.key} style={{ textAlign: "right" }}>{outcome.label}</th>)}</tr></thead>
              <tbody>{data.hours.map((hour) => <tr key={hour.bucket}>
                <th scope="row" className="mono">{utcTime(hour.bucket)}</th>
                <td className="mono">{hour.observedFrom ? utcTime(hour.observedFrom) : data.countersAvailable ? "Not observed" : "Unavailable"}</td>
                {outcomes.map((outcome) => <td key={outcome.key} className="mono" style={{ textAlign: "right" }}>{hour.counts?.[outcome.key].toLocaleString() ?? "—"}</td>)}
              </tr>)}</tbody>
            </table>
          </div>
        </details>
        <p className="section-meta ops-notice">Counters are best effort. During a database outage, failed requests may also fail to record a counter. This authenticated diagnostic view does not replace an external availability monitor.</p>
      </>}
    </>
  );
}
