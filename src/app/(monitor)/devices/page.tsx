import type { Metadata } from "next";

import { FleetExplorer } from "@/components/operations/FleetExplorer";
import { isAdminRole } from "@/lib/roles";
import { requireSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "Devices" };

export default async function DevicesPage() {
  const session = await requireSession();

  return (
    <>
      <div className="page-heading"><div><div className="eyebrow">Research node registry</div><h1 className="page-title">Field sensing devices</h1><p className="page-description">LoRaWAN nodes contributing observations to the FCRI urban sensing programme.</p></div></div>
      <FleetExplorer canManage={isAdminRole(session.user.role)} />
    </>
  );
}
