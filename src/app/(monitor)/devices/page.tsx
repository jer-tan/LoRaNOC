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
      <div className="page-heading"><div><div className="eyebrow">Research node registry</div><h1 className="page-title">Field sensing devices</h1><p className="page-description">LoRaWAN nodes contributing observations to the FCRI urban sensing programme.</p></div></div>
      <DevicesExplorer initialDevices={devices} />
    </>
  );
}
