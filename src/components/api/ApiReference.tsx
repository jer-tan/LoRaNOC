"use client";

import { ArrowDownToLine, Check, Copy, LoaderCircle, Send } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ApiKeyManagement } from "@/components/api/ApiKeyManagement";
import type { DeviceSummary } from "@/lib/api-types";
import { buildDeviceReadingsPath, fetchDeviceReadings, type DeviceReadingsRequest, type DeviceReadingsResult } from "@/lib/device-readings-request";

const initialRequest: DeviceReadingsRequest = {
  deviceId: "",
  at: "",
  since: "",
  until: "",
  beforeId: "",
  limit: "50",
};

const parameters = [
  { name: "applicationId", type: "string", description: "Exact application scope. An empty value selects the unspecified application. If omitted, a device ID shared by applications returns 409." },
  { name: "at", type: "timestamp", description: "Snapshot time. Defaults to now; must not be in the future." },
  { name: "since", type: "timestamp", description: "Inclusive start of the history range." },
  { name: "until", type: "timestamp", description: "Inclusive end of the history range. Must be on or after since." },
  { name: "beforeId", type: "string", description: "Exclusive cursor from history.nextBeforeId for the next page." },
  { name: "limit", type: "integer", description: "Number of history items, from 1 to 100. Defaults to 50." },
];

const exampleReading = {
  id: "42", applicationId: "uhi-monitor", receivedAt: "2026-09-12T11:59:59.000Z",
  serverReceivedAt: "2026-09-12T12:00:00.000Z", fCnt: "152", fPort: 10,
  gatewayId: "campus-gateway-01", rssi: -82, snr: 7.5,
  decodedPayload: { valid: { sht45: true }, sht45: { temperature_c: 31.4, relative_humidity_percent: 60.2 } },
};
const responseExample = JSON.stringify({
  deviceId: "uhi-node-01",
  asOf: "2026-09-12T12:01:00.000Z",
  status: { state: "online", lastReceivedAt: "2026-09-12T12:00:00.000Z", onlineWindowSeconds: 300 },
  latest: exampleReading,
  history: { items: [exampleReading], hasMore: false, nextBeforeId: null },
}, null, 2);

function deviceSelection(device: Pick<DeviceSummary, "applicationId" | "deviceId">) {
  return JSON.stringify([device.applicationId ?? "", device.deviceId]);
}

export function ApiReference({ baseUrl }: { baseUrl: string }) {
  const [request, setRequest] = useState(initialRequest);
  const [devices, setDevices] = useState<DeviceSummary[]>([]);
  const [deviceRefresh, setDeviceRefresh] = useState(0);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [devicesError, setDevicesError] = useState("");
  const [result, setResult] = useState<DeviceReadingsResult | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const pendingRequest = useRef<AbortController | null>(null);

  useEffect(() => () => pendingRequest.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadDevices() {
      try {
        const response = await fetch("/api/devices", { cache: "no-store", signal: controller.signal });
        if (response.status === 401) throw new Error("Your session has expired. Sign in again to load devices.");
        if (!response.ok) throw new Error("Unable to load devices. Try again.");
        const body = await response.json() as { devices: DeviceSummary[] };
        if (!Array.isArray(body.devices)) throw new Error("Unable to load devices. Try again.");
        if (!controller.signal.aborted) { setDevices(body.devices); setDevicesError(""); }
      } catch (reason) {
        if (!controller.signal.aborted) setDevicesError(reason instanceof Error ? reason.message : "Unable to load devices.");
      } finally {
        if (!controller.signal.aborted) setDevicesLoading(false);
      }
    }
    void loadDevices();
    return () => controller.abort();
  }, [deviceRefresh]);

  const deviceId = request.deviceId.trim();
  let requestPath: string | null = null;
  try { requestPath = buildDeviceReadingsPath(request); } catch { /* Invalid Unicode in the device ID. */ }
  const validDeviceId = Boolean(deviceId && deviceId !== "." && deviceId !== ".." && requestPath);
  const quotedBaseUrl = `'${baseUrl.replace(/'/g, "'\\''")}'`;
  const curlCommand = `curl --fail-with-body --silent --show-error \\\n  --header "Authorization: Bearer $LORANOC_API_KEY" \\\n  "$LORANOC_URL${requestPath ?? "/api/devices/{deviceId}/readings"}"`;
  const setupCommand = `LORANOC_URL=${quotedBaseUrl}
printf 'API key: '
read -rs LORANOC_API_KEY
printf '\\n'`;

  function update(field: keyof DeviceReadingsRequest, value: string) {
    setRequest((current) => ({ ...current, [field]: value }));
    setCopyMessage("");
  }

  function selectDevice(value: string) {
    const device = devices.find((candidate) => deviceSelection(candidate) === value);
    setRequest((current) => ({ ...current, deviceId: device?.deviceId ?? "", applicationId: device ? device.applicationId ?? "" : undefined }));
    setCopyMessage("");
  }

  async function copyRequest() {
    try {
      await navigator.clipboard.writeText(curlCommand);
      setCopyMessage("Request copied");
    } catch {
      setCopyMessage("Select the request text to copy it.");
    }
  }

  async function sendRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validDeviceId || !requestPath) return;
    pendingRequest.current?.abort();
    const controller = new AbortController();
    pendingRequest.current = controller;
    setSending(true);
    setError("");
    setResult(null);
    try {
      const response = await fetchDeviceReadings(requestPath, controller.signal);
      if (!controller.signal.aborted) setResult(response);
    } catch {
      if (!controller.signal.aborted) setError("The request could not be sent. Check your connection and try again.");
    } finally {
      if (!controller.signal.aborted) setSending(false);
      if (pendingRequest.current === controller) pendingRequest.current = null;
    }
  }

  return (
    <div className="api-docs">
      <div className="api-docs-layout">
        <div className="api-docs-main">
          <section className="panel api-endpoint" aria-labelledby="device-readings-title">
            <div className="api-endpoint-heading">
              <div>
                <div className="field-label">Device readings</div>
                <h2 id="device-readings-title">Get status and readings</h2>
                <p>Retrieve a device snapshot and a page of uplinks across all sessions.</p>
              </div>
              <a className="button api-spec-link" href="/api/openapi/device-readings" download>
                <ArrowDownToLine size={14} aria-hidden="true" /> OpenAPI file
              </a>
            </div>
            <div className="api-route" aria-label="GET /api/devices/{deviceId}/readings">
              <span className="api-method">GET</span><code>/api/devices/&#123;deviceId&#125;/readings</code>
            </div>

            <form onSubmit={sendRequest} className="api-request-form">
              <div className="api-section-heading">
                <div><h3>Build a request</h3><p>Select a device and application to test this endpoint with your current session.</p></div>
                <span className="api-session-label"><span className="status-dot" /> Uses your session</span>
              </div>

              <div className="api-fields">
                <div className="api-field">
                  <label htmlFor="api-device-id">Device ID <span>Required</span></label>
                  <select id="api-device-id" className="control mono" value={deviceId ? deviceSelection({ deviceId: request.deviceId, applicationId: request.applicationId ?? null }) : ""} onChange={(event) => selectDevice(event.target.value)} required disabled={devicesLoading || Boolean(devicesError) || devices.length === 0} aria-describedby="api-device-help">
                    <option value="">{devicesLoading ? "Loading devices…" : devices.length ? "Select a device" : "No devices found"}</option>
                    {devices.map((device) => <option key={deviceSelection(device)} value={deviceSelection(device)}>{device.deviceId} · {device.applicationId || "Unspecified application"}</option>)}
                  </select>
                  <small id="api-device-help">{devicesError ? <>{devicesError} <button className="api-inline-link" type="button" onClick={() => { setDevicesLoading(true); setDevicesError(""); setDeviceRefresh((value) => value + 1); }}>Retry</button></> : <>Choose an application-scoped identity from <Link href="/devices">Devices</Link>.</>}</small>
                </div>
                <div className="api-field">
                  <label htmlFor="api-limit">History limit</label>
                  <input id="api-limit" className="control mono" type="number" min="1" max="100" step="1" value={request.limit} onChange={(event) => update("limit", event.target.value)} />
                  <small>1–100 items · default 50</small>
                </div>
                <div className="api-field">
                  <label htmlFor="api-at">Snapshot at</label>
                  <input id="api-at" className="control mono" value={request.at} onChange={(event) => update("at", event.target.value)} placeholder="2026-09-12T12:00:00Z" />
                  <small>Optional · defaults to now</small>
                </div>
                <div className="api-field">
                  <label htmlFor="api-since">History since</label>
                  <input id="api-since" className="control mono" value={request.since} onChange={(event) => update("since", event.target.value)} placeholder="2026-09-01T00:00:00Z" />
                  <small>Optional · inclusive</small>
                </div>
                <div className="api-field">
                  <label htmlFor="api-until">History until</label>
                  <input id="api-until" className="control mono" value={request.until} onChange={(event) => update("until", event.target.value)} placeholder="2026-09-12T12:00:00Z" />
                  <small>Optional · inclusive</small>
                </div>
                <div className="api-field">
                  <label htmlFor="api-before-id">Before ID</label>
                  <input id="api-before-id" className="control mono" value={request.beforeId} onChange={(event) => update("beforeId", event.target.value)} placeholder="e.g. 42" inputMode="numeric" />
                  <small>Optional · history cursor</small>
                </div>
              </div>
              {deviceId && !validDeviceId ? <p className="api-field-error" role="alert">Select a valid device ID; “.” and “..” cannot be used in a URL path.</p> : null}
              <p className="api-timestamp-note">Timestamps must include a timezone, such as <code>2026-09-12T12:00:00Z</code>.</p>

              <div className="api-request-preview">
                <div className="api-preview-heading"><span className="field-label">Request URL</span><span className="api-method">GET</span></div>
                <code>{requestPath ?? "/api/devices/{deviceId}/readings"}</code>
              </div>
              <div className="api-request-actions">
                <span>Requests use your signed-in browser session.</span>
                <button className="button primary" type="submit" disabled={!validDeviceId || sending}>
                  {sending ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
                  {sending ? "Sending…" : "Send request"}
                </button>
              </div>
            </form>
          </section>

          <section className="panel api-response" aria-labelledby="response-title">
            <div className="api-panel-heading">
              <div><div className="field-label">Live response</div><h2 id="response-title">Response</h2></div>
              {result ? <span className={`api-result-status${result.ok ? "" : " error"}`} role="status">HTTP {result.status}</span> : null}
            </div>
            {error ? <div className="api-response-error" role="alert">{error}</div> : null}
            {result ? <>
              <p className="api-response-path mono">{result.path}</p>
              {result.status === 401 ? <p className="api-response-error">Your session has expired. <Link href="/login">Sign in again</Link>.</p> : null}
              <pre className="json-view api-result-body" aria-label="Response body" tabIndex={0}><code>{result.body}</code></pre>
            </> : !error ? <div className="api-response-empty"><strong>No request sent yet</strong><span>Select a device and send a request to inspect its response here.</span></div> : null}
          </section>

          <section className="panel api-reference-section" aria-labelledby="parameters-title">
            <div className="api-panel-heading"><div><div className="field-label">Reference</div><h2 id="parameters-title">Query parameters</h2></div><span className="section-meta">All optional</span></div>
            <div className="table-scroll">
              <table className="api-parameter-table">
                <thead><tr><th>Parameter</th><th>Type</th><th>Description</th></tr></thead>
                <tbody>{parameters.map((parameter) => <tr key={parameter.name}><td><code>{parameter.name}</code></td><td>{parameter.type}</td><td>{parameter.description}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="api-reference-note">History filters apply to <code>receivedAt</code>; the snapshot uses the application&apos;s <code>serverReceivedAt</code>. Date filters and the cursor do not change <code>status</code> or <code>latest</code>.</p>
          </section>
        </div>

        <aside className="api-docs-aside" aria-label="API usage guide">
          <ApiKeyManagement />

          <section className="panel api-guide-section" aria-labelledby="public-link-title">
            <h2 id="public-link-title">Public JSON links</h2>
            <p>Choose a device from <Link className="api-inline-link" href="/devices">Devices</Link> and use <strong>Share latest reading</strong>. An HTTP GET to that URL returns the device’s latest reading and status without a session or API key.</p>
          </section>

          <section className="panel api-guide-section" aria-labelledby="operations-api-title">
            <h2 id="operations-api-title">Field operations APIs</h2>
            <p>Inventory, current alerts, gateway traffic, comparisons, and ingestion health use your signed-in session.</p>
            <a className="button" href="/api/openapi/field-operations" download><ArrowDownToLine size={14} aria-hidden="true" /> Field operations OpenAPI</a>
          </section>

          <section className="panel api-guide-section" aria-labelledby="curl-title">
            <div className="field-label">02 / Request</div>
            <div className="api-guide-heading"><h2 id="curl-title">Use curl</h2><button className="button api-copy" type="button" onClick={copyRequest} disabled={!validDeviceId} aria-label="Copy curl request">{copyMessage === "Request copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} Copy</button></div>
            <p>Create a key above, then choose a device and filters in the request builder to update this example.</p>
            <details className="api-details">
              <summary>Set up your terminal</summary>
              <p>Run this once and paste your API key when prompted. The key is not echoed or saved in shell history.</p>
              <pre className="json-view api-code"><code>{setupCommand}</code></pre>
            </details>
            <pre className="json-view api-code"><code>{curlCommand}</code></pre>
            <span className="api-copy-message" role="status">{copyMessage}</span>
          </section>

          <section className="panel api-guide-section" aria-labelledby="interpret-title">
            <div className="field-label">03 / Interpret</div>
            <h2 id="interpret-title">Read the result</h2>
            <ul className="api-guide-list">
              <li><code>status.state</code> is online when an uplink arrived less than <code>status.onlineWindowSeconds</code> seconds before <code>asOf</code>; otherwise it is offline. It is unknown before the first uplink.</li>
              <li><code>status.onlineWindowSeconds</code> uses the currently registered expected interval × allowed missed intervals, or 300 seconds for an unconfigured device. The current configuration also applies to historical snapshots.</li>
              <li><code>latest.decodedPayload</code> contains available sensor values and validity flags. It can be null.</li>
              <li><code>history.items</code> contains readings in descending uplink ID order.</li>
              <li>When <code>history.hasMore</code> is true, pass <code>nextBeforeId</code> as <code>beforeId</code>, use the first <code>asOf</code> as <code>at</code>, and keep the same application scope and date filters.</li>
            </ul>
            <p>Connectivity is inferred from received uplinks; it is not a stored status log. Concurrent commits or deletions can change later pages.</p>
            <details className="api-details">
              <summary>Example response</summary>
              <pre className="json-view api-code"><code>{responseExample}</code></pre>
            </details>
          </section>

          <section className="panel api-guide-section" aria-labelledby="errors-title">
            <div className="field-label">04 / Troubleshooting</div>
            <h2 id="errors-title">Response codes</h2>
            <dl className="api-status-list">
              <div><dt>400</dt><dd>Invalid device ID or query parameters.</dd></div>
              <div><dt>401</dt><dd>Sign in again; the session is missing or expired.</dd></div>
              <div><dt>404</dt><dd>No uplinks exist for that device and application.</dd></div>
              <div><dt>409</dt><dd>The device ID belongs to multiple applications. Supply <code>applicationId</code>; use an empty value for the unspecified application.</dd></div>
              <div><dt>500</dt><dd>Readings could not be loaded; try again later.</dd></div>
            </dl>
            <p>Errors use <code>application/problem+json</code>.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
