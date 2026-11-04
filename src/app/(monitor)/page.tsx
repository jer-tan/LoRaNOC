import type { Metadata } from "next";
import Link from "next/link";
import { OperationsError } from "@/lib/operations-error";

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
  const applicationId = typeof query.applicationId === "string" ? query.applicationId.trim().slice(0, 255) : undefined;

  let result;
  try {
    result = await Promise.all([
      listUplinks({ deviceId: deviceId || undefined, applicationId, search: search || undefined, limit: 50 }),
      getStats(), listDevices(),
    ]);
  } catch (error) {
    if (error instanceof OperationsError && error.status === 409) return <div className="panel ops-block"><h1 className="page-title">Choose a field device</h1><p>{error.message}</p><Link className="button" href="/devices">Open devices</Link></div>;
    throw error;
  }
  const [initial, stats, devices] = result;

  return (
    <>
      <div className="page-heading">
        <div><div className="eyebrow">FCRI Urban Heat Island Observatory</div><h1 className="page-title">Live environmental uplinks</h1></div>
      </div>
      <LiveUplinkFeed key={JSON.stringify([applicationId, deviceId, search])} initial={initial} initialStats={stats} devices={devices} initialFilter={{ deviceId, applicationId, search }} endpoint={getServerEnv().BETTER_AUTH_URL.replace(/\/$/, "")} />
    </>
  );
}
