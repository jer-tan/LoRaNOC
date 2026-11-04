import type { Metadata } from "next";

import { GatewayExplorer } from "@/components/operations/GatewayExplorer";
import { OperationsHeading } from "@/components/operations/OperationsShared";
import { requireSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "Gateway traffic" };

export default async function GatewaysPage() {
  await requireSession();
  return <><OperationsHeading title="Gateway traffic" description="Inspect reception activity and the field devices heard over the trailing 24 hours." /><GatewayExplorer /></>;
}
