import type { Metadata } from "next";

import { DevicesExplorer } from "@/components/devices/DevicesExplorer";
import { listDevices } from "@/lib/data/telemetry";
import { requireSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "Devices" };

export default async function DevicesPage() {
  await requireSession();
  const devices = await listDevices();

  return (
    <>
      <div className="page-heading"><div><div className="eyebrow">Fleet inventory</div><h1 className="page-title">Discovered devices</h1><p className="page-description">Every node that has delivered an authenticated TTN uplink.</p></div></div>
      <DevicesExplorer initialDevices={devices} />
    </>
  );
}
