import type { GatewayReceptionResponse } from "@/lib/api-types";
import { formatExactTime } from "@/lib/formatters/time";

export function GatewayReceptions({ receptions }: { receptions: GatewayReceptionResponse[] }) {
  if (receptions.length === 0) return <p className="text-muted">No gateway reception metadata was supplied.</p>;

  return (
    <div className="gateway-list">
      {receptions.map((reception) => (
        <div className="gateway-row" key={reception.id}>
          <div><div className="gateway-label">Gateway</div><div className="detail-value mono">{reception.gatewayId ?? "Unknown"}</div></div>
          <div><div className="gateway-label">RSSI</div><div className="detail-value mono">{reception.rssi === null ? "—" : `${reception.rssi} dBm`}</div></div>
          <div><div className="gateway-label">SNR</div><div className="detail-value mono">{reception.snr === null ? "—" : `${reception.snr} dB`}</div></div>
          <div title={formatExactTime(reception.receivedAt)}><div className="gateway-label">Channel RSSI</div><div className="detail-value mono">{reception.channelRssi === null ? "—" : `${reception.channelRssi} dBm`}</div></div>
        </div>
      ))}
    </div>
  );
}
