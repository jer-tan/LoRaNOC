import Link from "next/link";

export default function NotFound() {
  return <main className="error-page"><div><div className="eyebrow">404</div><h1 className="page-title">Telemetry record not found</h1><p className="empty-copy">The requested device or uplink does not exist.</p><Link className="button" href="/">Return to uplinks</Link></div></main>;
}
