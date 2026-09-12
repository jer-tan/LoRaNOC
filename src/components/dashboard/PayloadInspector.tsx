"use client";

import { Check, ChevronDown, ChevronRight, Copy, LoaderCircle, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { GatewayReceptions } from "@/components/dashboard/GatewayReceptions";
import type { UplinkDetailResponse } from "@/lib/api-types";
import { getDecodedPayloadWarnings } from "@/lib/formatters/sensors";
import { formatExactTime } from "@/lib/formatters/time";
import { formatBandwidthKHz, formatFrequencyMHz } from "@/lib/lorawan/radio";

function DetailItem({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return <div className="detail-item"><div className="detail-label">{label}</div><div className={`detail-value${mono ? " mono" : ""}`}>{value ?? "—"}</div></div>;
}

function JsonBlock({ value }: { value: unknown }) {
  return <pre className="json-view">{JSON.stringify(value, null, 2)}</pre>;
}

export function PayloadInspector({ uplinkId, onClose }: { uplinkId: string; onClose: () => void }) {
  const [data, setData] = useState<UplinkDetailResponse | null>(null);
  const [error, setError] = useState("");
  const [rawOpen, setRawOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/uplinks/${encodeURIComponent(uplinkId)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login");
          return null;
        }
        if (!response.ok) throw new Error("Unable to load uplink details");
        return response.json() as Promise<UplinkDetailResponse>;
      })
      .then((detail) => detail && setData(detail))
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === "AbortError")) setError("Unable to load uplink details");
      });
    return () => controller.abort();
  }, [router, uplinkId]);

  useEffect(() => {
    function escape(event: KeyboardEvent) { if (event.key === "Escape") onClose(); }
    document.addEventListener("keydown", escape);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", escape); document.body.style.overflow = ""; };
  }, [onClose]);

  async function copyRaw() {
    if (!data) return;
    await navigator.clipboard.writeText(JSON.stringify(data.rawPayload, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const decodedPayloadWarnings = getDecodedPayloadWarnings(data?.rawPayload);

  return (
    <>
      <button className="drawer-backdrop" aria-label="Close uplink details" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Uplink Details">
        <header className="drawer-header">
          <div className="drawer-header-copy"><div className="drawer-title">Uplink Details</div><div className="drawer-subtitle mono">Packet #{uplinkId}</div></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="drawer-body">
          {error ? <div className="form-error" role="alert">{error}</div> : null}
          {!data && !error ? <div className="empty-state" style={{ minHeight: 260 }}><LoaderCircle size={22} className="animate-spin text-muted" /></div> : null}
          {data ? (
            <>
              <div className="section-heading"><div className="section-title">Device</div><div className="section-meta" title={formatExactTime(data.receivedAt)}>{formatExactTime(data.receivedAt)}</div></div>
              <div className="detail-grid">
                <DetailItem label="Device ID" value={data.deviceId} mono />
                <DetailItem label="Application ID" value={data.applicationId} mono />
                <DetailItem label="DevEUI" value={data.devEui} mono />
              </div>

              <div className="section-heading"><div className="section-title">LoRaWAN</div></div>
              <div className="detail-grid">
                <DetailItem label="FPort" value={data.fPort} mono />
                <DetailItem label="FCnt" value={data.fCnt} mono />
                <DetailItem label="Data Rate" value={data.dataRate === null ? null : `DR${data.dataRate}`} mono />
                <DetailItem label="Channel" value={data.channel === null ? null : `Ch${data.channel}`} mono />
                <DetailItem label="Frequency" value={formatFrequencyMHz(data.frequency)} mono />
                <DetailItem label="Spreading Factor" value={data.spreadingFactor ? `SF${data.spreadingFactor}` : null} mono />
                <DetailItem label="Bandwidth" value={formatBandwidthKHz(data.bandwidth)} mono />
                <DetailItem label="Consumed Airtime" value={data.consumedAirtime} mono />
              </div>

              <div className="section-heading"><div className="section-title">Radio</div></div>
              <div className="detail-grid">
                <DetailItem label="Strongest Gateway" value={data.gatewayId} mono />
                <DetailItem label="RSSI" value={data.rssi === null ? null : `${data.rssi} dBm`} mono />
                <DetailItem label="SNR" value={data.snr === null ? null : `${data.snr} dB`} mono />
              </div>

              <div className="section-heading"><div className="section-title">Decoded Payload</div></div>
              {decodedPayloadWarnings.length > 0 ? (
                <div className="payload-warnings" role="status">
                  <div className="payload-warnings-label">Decoder warning</div>
                  <ul>
                    {decodedPayloadWarnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}
                  </ul>
                </div>
              ) : null}
              <JsonBlock value={data.decodedPayload} />

              <div className="section-heading"><div className="section-title">Gateway Receptions</div><div className="section-meta">{data.gatewayReceptions.length} reception{data.gatewayReceptions.length === 1 ? "" : "s"}</div></div>
              <GatewayReceptions receptions={data.gatewayReceptions} />

              <div className="section-heading">
                <button className="button" type="button" onClick={() => setRawOpen((value) => !value)} aria-expanded={rawOpen}>
                  {rawOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Raw TTN Request
                </button>
                <div className="json-actions"><button className="button" type="button" onClick={copyRaw}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy JSON"}</button></div>
              </div>
              {rawOpen ? <JsonBlock value={data.rawPayload} /> : null}
            </>
          ) : null}
        </div>
      </aside>
    </>
  );
}
