"use client";

import { CircleAlert } from "lucide-react";

export default function MonitorError({ reset }: { error: Error; reset: () => void }) {
  return <div className="error-page"><div><CircleAlert size={28} className="text-muted" /><div className="empty-title">Telemetry could not be loaded</div><p className="empty-copy">Verify the Neon connection and try the request again.</p><button className="button" type="button" onClick={reset}>Try again</button></div></div>;
}
