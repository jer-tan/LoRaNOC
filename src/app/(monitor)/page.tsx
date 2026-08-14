import type { Metadata } from "next";

import { LiveUplinkFeed } from "@/components/dashboard/LiveUplinkFeed";
import { getServerEnv } from "@/lib/env";
import { getStats, listDevices, listUplinks } from "@/lib/data/telemetry";
import { requireSession } from "@/lib/require-session";
import { deviceIdSchema } from "@/lib/ttn/validation";

export const metadata: Metadata = { title: "Live uplinks" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSession();
  const query = await searchParams;
  const rawDevice = typeof query.device === "string" ? query.device : "";
  const rawSearch = typeof query.q === "string" ? query.q : "";
  const deviceId = rawDevice && deviceIdSchema.safeParse(rawDevice).success ? rawDevice : "";
  const search = rawSearch.slice(0, 255);

  const [initial, stats, devices] = await Promise.all([
    listUplinks({ deviceId: deviceId || undefined, search: search || undefined, limit: 50 }),
    getStats(),
    listDevices(),
  ]);

  return (
    <>
      <div className="page-heading">
        <div><div className="eyebrow">Packet operations</div><h1 className="page-title">Live uplink feed</h1><p className="page-description">The Things Network → authenticated backend → Neon PostgreSQL</p></div>
        <div className="status-chip"><span className="status-dot" />Database-backed</div>
      </div>
      <LiveUplinkFeed initial={initial} initialStats={stats} devices={devices} initialFilter={{ deviceId, search }} endpoint={getServerEnv().BETTER_AUTH_URL.replace(/\/$/, "")} />
    </>
  );
}
