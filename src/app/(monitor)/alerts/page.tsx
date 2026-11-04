import type { Metadata } from "next";
import { AlertsExplorer } from "@/components/operations/AlertsExplorer";
import { OperationsHeading } from "@/components/operations/OperationsShared";
import { requireSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "Current alerts" };
export default async function AlertsPage() {
  await requireSession();
  return <><OperationsHeading title="Current field alerts" description="Overdue reporting and invalid sensor readings that need attention." /><AlertsExplorer /></>;
}
