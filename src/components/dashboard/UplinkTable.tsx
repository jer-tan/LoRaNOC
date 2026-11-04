"use client";

import { RadioTower } from "lucide-react";

import type { UplinkListItem } from "@/lib/api-types";
import { formatPayloadSummary } from "@/lib/formatters/sensors";
import { formatDateTime, formatExactTime } from "@/lib/formatters/time";
import { formatBandwidthKHz, formatFrequencyMHz } from "@/lib/lorawan/radio";

export function UplinkTable({
  items,
  newIds,
  onInspect,
  endpoint,
}: {
  items: UplinkListItem[];
  newIds: Set<string>;
  onInspect: (id: string) => void;
  endpoint: string;
}) {
  if (items.length === 0) {
    return (
      <div className="empty-state">
        <div>
          <div className="empty-icon"><RadioTower size={24} /></div>
          <div className="empty-title">Waiting for LoRaWAN uplinks</div>
          <div className="empty-copy">No uplinks received yet.</div>
          <div className="endpoint-box mono">POST {endpoint}/api/ttn/webhook</div>
        </div>
      </div>
    );
  }

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead><tr><th>Date / Time</th><th>Device ID</th><th>Gateway</th><th>FCnt</th><th>RSSI</th><th>SNR</th><th>DR / Channel</th><th>Port</th><th>Decoded Payload</th></tr></thead>
        <tbody>
          {items.map((item) => {
            const frequency = formatFrequencyMHz(item.frequency);
            const bandwidth = formatBandwidthKHz(item.bandwidth);
            const modulation = item.spreadingFactor === null
              ? bandwidth
              : [`SF${item.spreadingFactor}`, bandwidth].filter(Boolean).join(" / ");

            return (
              <tr className={newIds.has(item.id) ? "new-row" : ""} key={item.id} onClick={() => onInspect(item.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") onInspect(item.id); }} tabIndex={0}>
                <td className="mono" title={formatExactTime(item.receivedAt)}>{newIds.has(item.id) ? <span className="new-badge">NEW</span> : null}{formatDateTime(item.receivedAt)}</td>
                <td className="id-cell mono">{item.deviceId}<div className="section-meta">{item.applicationId || "Unspecified application"}</div></td>
                <td className="mono">{item.gatewayId ?? "—"}</td>
                <td className="mono">{item.fCnt ?? "—"}</td>
                <td className={`mono${item.rssi !== null && item.rssi >= -90 ? " signal-good" : item.rssi !== null && item.rssi < -110 ? " signal-warn" : ""}`}>{item.rssi === null ? "—" : `${item.rssi} dBm`}</td>
                <td className="mono">{item.snr === null ? "—" : `${item.snr} dB`}</td>
                <td className="radio-data-cell mono" title={[frequency, modulation, "AS_920_923 frequency plan"].filter(Boolean).join(" · ")}>
                  <span className="radio-data-primary">{item.dataRate === null ? "DR—" : `DR${item.dataRate}`}<span aria-hidden="true"> · </span>{item.channel === null ? "Ch—" : `Ch${item.channel}`}</span>
                  <span className="radio-data-secondary">{[modulation, frequency].filter(Boolean).join(" · ") || "Radio metadata unavailable"}</span>
                </td>
                <td className="mono">{item.fPort ?? "—"}</td>
                <td className="payload-cell" title={formatPayloadSummary(item.decodedPayload, 20)}>{formatPayloadSummary(item.decodedPayload)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
