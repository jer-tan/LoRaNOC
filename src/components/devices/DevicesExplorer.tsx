"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { DeviceSummary } from "@/lib/api-types";
import { formatRelativeTime } from "@/lib/formatters/time";

export function DevicesExplorer({ initialDevices }: { initialDevices: DeviceSummary[] }) {
  const [devices, setDevices] = useState(initialDevices);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/devices?search=${encodeURIComponent(search)}`, { cache: "no-store", signal: controller.signal });
        if (response.status === 401) { window.location.replace("/login"); return; }
        if (!response.ok) throw new Error();
        const body = await response.json() as { devices: DeviceSummary[] };
        setDevices(body.devices);
        setError("");
      } catch (reason) {
        if (!(reason instanceof DOMException && reason.name === "AbortError")) setError("Unable to search devices");
      }
    }, 250);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [search]);

  return (
    <section className="panel">
      <div className="toolbar">
        <div className="field-group"><Search size={14} className="text-muted" /><input className="control search mono" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search device ID…" aria-label="Search devices" /></div>
        <div className="toolbar-spacer" />
        <span className="section-meta">{devices.length} discovered</span>
      </div>
      {error ? <div className="form-error" style={{ margin: 10 }} role="alert">{error}</div> : null}
      {devices.length === 0 ? <div className="empty-state"><div><div className="empty-title">No devices found</div><div className="empty-copy">Devices appear here after their first accepted TTN uplink.</div></div></div> : (
        <div className="table-scroll"><table className="data-table" style={{ minWidth: 900 }}>
          <thead><tr><th>Device ID</th><th>Application</th><th>Last Seen</th><th>Total Uplinks</th><th>Last RSSI</th><th>Last SNR</th><th>Gateway</th></tr></thead>
          <tbody>{devices.map((device) => (
            <tr key={device.deviceId} tabIndex={0} onClick={() => router.push(`/devices/${encodeURIComponent(device.deviceId)}`)} onKeyDown={(event) => { if (event.key === "Enter") router.push(`/devices/${encodeURIComponent(device.deviceId)}`); }}>
              <td className="id-cell mono">{device.deviceId}</td>
              <td className="mono">{device.applicationId ?? "—"}</td>
              <td title={new Date(device.lastSeen).toLocaleString()}>{formatRelativeTime(device.lastSeen)}</td>
              <td className="mono">{new Intl.NumberFormat().format(device.totalUplinks)}</td>
              <td className="mono">{device.lastRssi === null ? "—" : `${device.lastRssi} dBm`}</td>
              <td className="mono">{device.lastSnr === null ? "—" : `${device.lastSnr} dB`}</td>
              <td className="mono">{device.gatewayId ?? "—"}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}
