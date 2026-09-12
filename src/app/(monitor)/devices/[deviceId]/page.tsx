import { Activity, RadioTower, Signal } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GatewayReceptions } from "@/components/dashboard/GatewayReceptions";
import { LiveUplinkFeed } from "@/components/dashboard/LiveUplinkFeed";
import { DeviceActivityProvider, DeviceOnlineStatus } from "@/components/devices/DeviceActivityStatus";
import { DataRateDistribution } from "@/components/devices/DataRateDistribution";
import { DeviceSensorHistory } from "@/components/devices/DeviceSensorHistory";
import { getDeviceDetail, getStats, listUplinks } from "@/lib/data/telemetry";
import { getServerEnv } from "@/lib/env";
import { formatExactTime, formatRelativeTime } from "@/lib/formatters/time";
import { requireSession } from "@/lib/require-session";
import { deviceIdSchema } from "@/lib/ttn/validation";

export const metadata: Metadata = { title: "Device detail" };

export default async function DevicePage({ params }: { params: Promise<{ deviceId: string }> }) {
  await requireSession();
  const { deviceId: rawDeviceId } = await params;
  const parsed = deviceIdSchema.safeParse(rawDeviceId);
  if (!parsed.success) notFound();

  const deviceId = parsed.data;
  const [device, initial, stats] = await Promise.all([
    getDeviceDetail(deviceId),
    listUplinks({ deviceId, limit: 50 }),
    getStats(),
  ]);
  if (!device) notFound();

  return (
    <DeviceActivityProvider initialLastRequestAt={device.lastRequestAt} initialNow={Date.parse(device.statusCheckedAt)}>
      <div className="page-heading">
        <div><div className="eyebrow">FCRI field telemetry</div><h1 className="page-title mono">{device.deviceId}</h1><p className="page-description">Application <span className="mono">{device.applicationId ?? "unknown"}</span>{device.devEui ? <> · DevEUI <span className="mono">{device.devEui}</span></> : null}</p></div>
        <DeviceOnlineStatus />
      </div>

      <section className="device-header-grid" aria-label="Latest device signal">
        <div className="device-identity"><div className="metric-label"><Activity size={13} />Last seen</div><div className="device-id" title={formatExactTime(device.lastSeen)}>{formatRelativeTime(device.lastSeen)}</div><div className="section-meta mono">{new Intl.NumberFormat().format(device.totalUplinks)} uplinks stored</div></div>
        <div className="device-signal"><div className="metric-label"><Signal size={13} />RSSI</div><div className="metric-value mono">{device.lastRssi === null ? "—" : `${device.lastRssi} dBm`}</div></div>
        <div className="device-signal"><div className="metric-label"><Activity size={13} />SNR</div><div className="metric-value mono">{device.lastSnr === null ? "—" : `${device.lastSnr} dB`}</div></div>
        <div className="device-signal"><div className="metric-label"><RadioTower size={13} />Gateway</div><div className="metric-value compact">{device.gatewayId ?? "—"}</div></div>
      </section>

      <DeviceSensorHistory key={deviceId} deviceId={deviceId} />

      <div className="section-heading"><div className="section-title">Radio Distribution</div><div className="section-meta">AS923 · DR occurrence and channel occupancy</div></div>
      <DataRateDistribution items={device.dataRateDistribution} unclassifiedCount={device.unclassifiedDataRateUplinks} />

      <LiveUplinkFeed initial={initial} initialStats={stats} devices={[]} initialFilter={{ deviceId, search: "" }} lockedDevice={deviceId} endpoint={getServerEnv().BETTER_AUTH_URL.replace(/\/$/, "")} />

      <div className="section-heading"><div className="section-title">Gateway Receptions</div><div className="section-meta">Latest observation for each gateway ID</div></div>
      <GatewayReceptions receptions={device.recentGatewayReceptions} />
    </DeviceActivityProvider>
  );
}
