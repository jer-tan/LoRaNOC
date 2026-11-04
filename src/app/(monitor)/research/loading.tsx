import { OperationsHeading } from "@/components/operations/OperationsShared";

export default function ResearchLoading() {
  return <>
    <OperationsHeading title="Research comparisons" description="Compare environmental measurements across field sites over one shared period." />
    <div className="panel ops-block" role="status">Loading field devices…</div>
    <div className="panel skeleton" style={{ minHeight: 240 }} aria-hidden="true" />
  </>;
}
