"use client";

import { memo, useId, useMemo, useState, type PointerEvent } from "react";

import { formatDateTime } from "@/lib/formatters/time";
import { createSensorPlot, type HistoryMetric, type HistoryPoint, type SensorPlotWindow } from "@/lib/sensor-history";

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const axisTime = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export const SensorHistoryChart = memo(function SensorHistoryChart({ metric, points, timeWindow }: {
  metric: HistoryMetric;
  points: HistoryPoint[];
  timeWindow?: SensorPlotWindow;
}) {
  const titleId = useId();
  const [inspectedIndex, setInspectedIndex] = useState<number | null>(null);
  const plot = useMemo(() => createSensorPlot(points, metric.key, timeWindow), [points, metric.key, timeWindow]);
  const index = Math.min(inspectedIndex ?? points.length - 1, points.length - 1);
  const point = points[index];
  const value = point?.values[metric.key] ?? null;
  const coordinate = plot.coordinates[index];

  function inspect(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width * 440;
    let closest = 0;
    for (let i = 1; i < plot.coordinates.length; i++) {
      if (Math.abs(plot.coordinates[i].x - x) < Math.abs(plot.coordinates[closest].x - x)) closest = i;
    }
    setInspectedIndex(closest);
  }

  return (
    <figure className="sensor-history-chart" aria-labelledby={titleId}>
      <figcaption className="sensor-chart-heading">
        <h3 id={titleId}>{metric.label}</h3>
        <span className="sensor-chart-value mono">{value === null ? "Unavailable" : number.format(value)}{value !== null && metric.unit ? <small>{metric.unit}</small> : null}</span>
      </figcaption>
      {plot.validCount === 0 ? <div className="sensor-chart-empty">No valid readings in this view</div> : (
        <svg className="sensor-chart-plot" viewBox="0 0 440 194" role="img" aria-label={`${metric.label} over time, ${metric.unit ?? "no unit"}. ${plot.validCount} valid readings. Use the reading slider for exact values.`} onPointerMove={inspect} onPointerDown={inspect} onPointerLeave={() => setInspectedIndex(null)}>
          {[0, 0.5, 1].map((fraction) => (
            <g key={fraction}>
              <line className="sensor-chart-gridline" x1={58} x2={426} y1={22 + fraction * 132} y2={22 + fraction * 132} />
              <text className="sensor-chart-axis" x={50} y={26 + fraction * 132} textAnchor="end">{number.format(plot.high - fraction * (plot.high - plot.low))}</text>
            </g>
          ))}
          <path className="sensor-chart-trace" d={plot.path} />
          {plot.coordinates.map(({ x, y }, i) => y !== null && plot.isolated[i]
            ? <circle className="sensor-chart-dot" key={points[i].id} cx={x} cy={y} r={3} /> : null)}
          {coordinate ? <line className="sensor-chart-cursor" x1={coordinate.x} x2={coordinate.x} y1={22} y2={154} /> : null}
          {coordinate?.y != null ? <circle className="sensor-chart-dot" cx={coordinate.x} cy={coordinate.y} r={4} /> : null}
          {points.length > 0 ? <>
            <text className="sensor-chart-axis" x={58} y={182}>{axisTime.format(new Date(plot.startTime))}</text>
            {plot.endTime > plot.startTime ? <text className="sensor-chart-axis" x={426} y={182} textAnchor="end">{axisTime.format(new Date(plot.endTime))}</text> : null}
          </> : null}
        </svg>
      )}
      <div className="sensor-chart-inspection">
        <span className="mono">{point ? formatDateTime(point.receivedAt) : "No uplinks"}</span>
        <span className="mono">FCnt {point?.fCnt ?? "—"}</span>
      </div>
      <input className="sensor-chart-slider" type="range" min={0} max={Math.max(0, points.length - 1)} value={Math.max(0, index)} disabled={points.length < 2} aria-label={`Inspect ${metric.label} readings`} aria-valuetext={`${point ? formatDateTime(point.receivedAt) : "No uplinks"}: ${value === null ? "Unavailable" : `${number.format(value)} ${metric.unit ?? ""}`}`} onChange={(event) => setInspectedIndex(Number(event.target.value))} />
      <div className="sensor-chart-summary">
        <span>{plot.validCount.toLocaleString()} / {points.length.toLocaleString()} valid</span>
        {plot.validCount > 0 ? <span className="mono">Min {number.format(plot.minimum)} · Max {number.format(plot.maximum)} {metric.unit}</span> : null}
      </div>
    </figure>
  );
});
