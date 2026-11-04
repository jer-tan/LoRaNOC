import { OperationsHeading, OperationsSummary } from "@/components/operations/OperationsShared";

export default function HealthLoading() {
  return <>
    <OperationsHeading title="Ingestion health" description="Check webhook delivery outcomes and telemetry storage independently." />
    <p className="ops-notice" role="status">Loading ingestion health…</p>
    <OperationsSummary items={["New deliveries", "Duplicate deliveries", "Invalid payloads", "Storage failures"].map((label) => ({ label, value: "—" }))} />
    <div className="panel skeleton" style={{ height: 260 }} />
  </>;
}
