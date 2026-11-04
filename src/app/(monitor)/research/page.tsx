import type { Metadata } from "next";

import { OperationsHeading } from "@/components/operations/OperationsShared";
import { ResearchExplorer } from "@/components/operations/ResearchExplorer";
import { listResearchDevices } from "@/lib/data/research";
import { RESEARCH_METRICS, ResearchError } from "@/lib/research";
import { requireSession } from "@/lib/require-session";

export const metadata: Metadata = { title: "Research comparisons · FCRI Urban Sensing Observatory" };

export default async function ResearchPage() {
  await requireSession();
  const asOf = new Date();
  let devices;
  try {
    devices = await listResearchDevices(asOf);
  } catch (error) {
    if (error instanceof ResearchError && error.status === 422) return <>
      <OperationsHeading title="Research comparisons" description="Compare environmental measurements across field sites over one shared period." />
      <div className="panel ops-block" role="alert"><p>{error.message}</p></div>
    </>;
    throw error;
  }
  return <>
    <OperationsHeading title="Research comparisons" description="Compare environmental measurements across field sites over one shared period." />
    <ResearchExplorer devices={devices} initialSelection={{
      devices: devices.slice(0, 1).map(({ applicationId, deviceId }) => ({ applicationId, deviceId })),
      metric: RESEARCH_METRICS[0].key, since: new Date(asOf.getTime() - 86400000).toISOString(), until: asOf.toISOString(),
    }} />
  </>;
}
