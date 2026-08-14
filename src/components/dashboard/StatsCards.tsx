"use client";

import { Activity, Clock3, Cpu, RadioTower } from "lucide-react";
import { useEffect, useState } from "react";

import type { StatsResponse } from "@/lib/api-types";
import { formatRelativeTime } from "@/lib/formatters/time";

export function StatsCards({ stats }: { stats: StatsResponse }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const metrics = [
    { label: "Total Uplinks", value: new Intl.NumberFormat().format(stats.totalUplinks), icon: Activity },
    { label: "Devices", value: new Intl.NumberFormat().format(stats.deviceCount), icon: Cpu },
    { label: "Last Uplink", value: formatRelativeTime(stats.lastUplinkAt), icon: Clock3 },
    { label: "Recent Gateway", value: stats.recentGateway ?? "—", icon: RadioTower, compact: true },
  ];

  return (
    <section className="stats-strip panel" aria-label="Network summary">
      {metrics.map((metric, index) => (
        <div className="metric" key={metric.label}>
          <div className="metric-label"><metric.icon size={13} /> {metric.label}</div>
          <div className={`metric-value${metric.compact ? " compact" : ""}`} title={String(metric.value)}>{metric.value}</div>
          {index === 0 ? <div className="metric-trace" /> : null}
        </div>
      ))}
    </section>
  );
}
