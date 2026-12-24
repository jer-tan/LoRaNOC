import { Activity, RadioTower, Signal } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { OperationsError } from "@/lib/operations-error";

import { GatewayReceptions } from "@/components/dashboard/GatewayReceptions";
import { LiveUplinkFeed } from "@/components/dashboard/LiveUplinkFeed";
import { DeviceActivityProvider, DeviceOnlineStatus } from "@/components/devices/DeviceActivityStatus";
import { DataRateDistribution } from "@/components/devices/DataRateDistribution";
import { DeviceSensorHistory } from "@/components/devices/DeviceSensorHistory";
import { DeviceShareLink } from "@/components/devices/DeviceShareLink";
import { getDeviceDetail, getStats, listUplinks } from "@/lib/data/telemetry";
import { getServerEnv } from "@/lib/env";
import { formatExactTime, formatRelativeTime } from "@/lib/formatters/time";
import { requireSession } from "@/lib/require-session";
import { deviceIdSchema } from "@/lib/ttn/validation";

export const metadata: Metadata = { title: "Device detail" };

export default async function DevicePage({ params, searchParams }: { params: Promise<{ deviceId: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  await requireSession();
  const { deviceId: rawDeviceId } = await params;
  const parsed = deviceIdSchema.safeParse(rawDeviceId);
  if (!parsed.success) notFound();

  const deviceId = parsed.data;
  const query = await searchParams;
  const rawScope = query?.applicationId;
  if (rawScope !== undefined && (typeof rawScope !== "string" || rawScope.length > 255)) notFound();
  const applicationId = typeof rawScope === "string" ? rawScope.trim() : undefined;
  let result;
  try {
    result = await Promise.all([getDeviceDetail(deviceId, applicationId), listUplinks({ deviceId, applicationId, limit: 50 }), getStats()]);
  } catch (error) {
    if (error instanceof OperationsError && error.status === 409) return <div className="panel ops-block"><h1 className="page-title">Choose a field device</h1><p>{error.message}</p><Link className="button" href="/devices">Open devices</Link></div>;
    throw error;
  }
  const [device, initial, stats] = result;
  if (!device) notFound();

  return (
    <DeviceActivityProvider key={JSON.stringify([device.applicationId, deviceId])} initialLastRequestAt={device.lastRequestAt} initialNow={Date.parse(device.statusCheckedAt)} onlineWindowSeconds={device.onlineWindowSeconds} maintenance={device.maintenance}>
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

      <DeviceShareLink deviceId={device.deviceId} applicationId={device.applicationId} />
      <DeviceSensorHistory key={JSON.stringify([device.applicationId, deviceId])} deviceId={deviceId} applicationId={device.applicationId ?? ""} />

      <div className="section-heading"><div className="section-title">Radio Distribution</div><div className="section-meta">AS923 · DR occurrence and channel occupancy</div></div>
      <DataRateDistribution items={device.dataRateDistribution} unclassifiedCount={device.unclassifiedDataRateUplinks} />

      <LiveUplinkFeed initial={initial} initialStats={stats} devices={[]} initialFilter={{ deviceId, applicationId: device.applicationId ?? "", search: "" }} lockedDevice={deviceId} endpoint={getServerEnv().BETTER_AUTH_URL.replace(/\/$/, "")} />

      <div className="section-heading"><div className="section-title">Gateway Receptions</div><div className="section-meta">Latest observation for each gateway ID</div></div>
      <GatewayReceptions receptions={device.recentGatewayReceptions} />
    </DeviceActivityProvider>
  );
}
