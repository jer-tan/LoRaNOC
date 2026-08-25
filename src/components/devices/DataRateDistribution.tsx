"use client";

import { useState, type KeyboardEvent } from "react";

import type { DataRateDistributionItem } from "@/lib/api-types";
import {
  AS920923_UPLINK_CHANNELS,
  formatBandwidthKHz,
  formatFrequencyMHz,
} from "@/lib/lorawan/radio";

const countFormatter = new Intl.NumberFormat("en");
const percentFormatter = new Intl.NumberFormat("en", {
  style: "percent",
  maximumFractionDigits: 1,
});

interface CountScale {
  maximum: number;
  ticks: number[];
}

interface PlotMargin {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ChannelSeriesItem {
  key: string;
  channel: number | null;
  label: string;
  frequencyLabel: string;
  uplinkCount: number;
  mapped: boolean;
}

function createCountScale(maximumValue: number, targetTickCount = 4): CountScale {
  if (maximumValue <= 0) return { maximum: 1, ticks: [0, 1] };

  const roughStep = maximumValue / targetTickCount;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalizedStep = roughStep / magnitude;
  const niceStep = normalizedStep <= 1
    ? 1
    : normalizedStep <= 2
      ? 2
      : normalizedStep <= 2.5
        ? 2.5
        : normalizedStep <= 5
          ? 5
          : 10;
  const step = Math.max(1, niceStep * magnitude);
  const maximum = Math.ceil(maximumValue / step) * step;
  const intervalCount = Math.round(maximum / step);

  return {
    maximum,
    ticks: Array.from({ length: intervalCount + 1 }, (_, index) => index * step),
  };
}

export function buildChannelSeries(item: DataRateDistributionItem): ChannelSeriesItem[] {
  const configuredChannels = AS920923_UPLINK_CHANNELS.map((definition) => {
    const uplinkCount = item.channels
      .filter((observation) => observation.channel === definition.channel)
      .reduce((total, observation) => total + observation.uplinkCount, 0);

    return {
      key: `channel-${definition.channel}`,
      channel: definition.channel,
      label: `Ch${definition.channel}`,
      frequencyLabel: formatFrequencyMHz(definition.frequency) ?? "—",
      uplinkCount,
      mapped: true,
    };
  });

  const unmappedChannels = item.channels
    .filter((observation) => observation.channel === null)
    .map((observation, index) => ({
      key: `unmapped-${observation.frequency ?? "unknown"}-${index}`,
      channel: null,
      label: observation.frequency === null ? "Unknown" : "Other RF",
      frequencyLabel: formatFrequencyMHz(observation.frequency) ?? "No frequency",
      uplinkCount: observation.uplinkCount,
      mapped: false,
    }));

  return [...configuredChannels, ...unmappedChannels];
}

function activateDataRate(
  event: KeyboardEvent<SVGGElement>,
  dataRate: number,
  setSelectedDataRate: (dataRate: number) => void,
) {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  setSelectedDataRate(dataRate);
}

function CountAxis({
  scale,
  margin,
  plotHeight,
  chartWidth,
}: {
  scale: CountScale;
  margin: PlotMargin;
  plotHeight: number;
  chartWidth: number;
}) {
  return (
    <>
      <text className="radio-axis-title" x={margin.left} y={17}>UPLINKS / COUNT</text>
      {scale.ticks.map((tick) => {
        const y = margin.top + plotHeight - (tick / scale.maximum) * plotHeight;
        return (
          <g key={tick}>
            <line
              className={tick === 0 ? "radio-axis-line" : "radio-grid-line"}
              x1={margin.left}
              x2={chartWidth - margin.right}
              y1={y}
              y2={y}
            />
            <text className="radio-axis-text" x={margin.left - 10} y={y + 3} textAnchor="end">
              {countFormatter.format(tick)}
            </text>
          </g>
        );
      })}
    </>
  );
}

export function DataRateDistribution({
  items,
  unclassifiedCount,
}: {
  items: DataRateDistributionItem[];
  unclassifiedCount: number;
}) {
  const [selectedDataRate, setSelectedDataRate] = useState<number | null>(null);
  const plottedItems = [...items].sort((left, right) => left.dataRate - right.dataRate);
  const classifiedTotal = plottedItems.reduce((total, item) => total + item.uplinkCount, 0);
  const observedDataRates = plottedItems.filter((item) => item.uplinkCount > 0).length;
  const dominantDataRate = plottedItems.reduce<DataRateDistributionItem | null>((dominant, item) => {
    if (dominant === null || item.uplinkCount > dominant.uplinkCount) return item;
    return dominant;
  }, null);
  const selectedItem = plottedItems.find((item) => item.dataRate === selectedDataRate) ?? null;

  if (classifiedTotal === 0) {
    return (
      <div className="panel data-rate-empty">
        No uplinks with complete AS923 data-rate metadata yet.
        {unclassifiedCount > 0 ? ` ${countFormatter.format(unclassifiedCount)} stored uplink${unclassifiedCount === 1 ? " is" : "s are"} unclassified.` : ""}
      </div>
    );
  }

  const channelSeries = selectedItem ? buildChannelSeries(selectedItem) : [];
  const activeChannels = channelSeries.filter((channel) => channel.uplinkCount > 0).length;
  const hasUnmappedChannels = channelSeries.some((channel) => !channel.mapped);
  const chartWidth = selectedItem ? Math.max(840, channelSeries.length * 82 + 86) : 840;
  const chartHeight = 300;
  const margin = { top: 38, right: 20, bottom: 66, left: 58 };
  const plotWidth = chartWidth - margin.left - margin.right;
  const plotHeight = chartHeight - margin.top - margin.bottom;
  const seriesLength = selectedItem ? channelSeries.length : plottedItems.length;
  const bandWidth = plotWidth / seriesLength;
  const barWidth = Math.min(selectedItem ? 46 : 54, bandWidth * (selectedItem ? 0.54 : 0.52));
  const maximumCount = selectedItem
    ? Math.max(...channelSeries.map((channel) => channel.uplinkCount), 0)
    : Math.max(...plottedItems.map((item) => item.uplinkCount), 0);
  const scale = createCountScale(maximumCount);

  return (
    <figure className="panel radio-analysis" aria-label="AS923 data-rate and channel distribution for this device">
      <header className="radio-analysis-header">
        <div className="radio-analysis-context">
          {selectedItem ? (
            <button className="radio-analysis-back" type="button" onClick={() => setSelectedDataRate(null)}>
              ← All DRs
            </button>
          ) : null}
          <div>
            <div className="radio-analysis-kicker mono">
              {selectedItem ? `CHANNEL OCCUPANCY / DR${selectedItem.dataRate}` : "DR OCCURRENCE / AS923"}
            </div>
            <div className="radio-analysis-note">
              {selectedItem
                ? `SF${selectedItem.spreadingFactor} / ${formatBandwidthKHz(selectedItem.bandwidth)} · configured channels shown side by side`
                : "Select a DR column to inspect its channels in this plot."}
            </div>
          </div>
        </div>
        <div className="radio-analysis-summary mono">
          {selectedItem ? (
            <>{countFormatter.format(selectedItem.uplinkCount)} uplinks · {activeChannels} active channel{activeChannels === 1 ? "" : "s"}</>
          ) : (
            <>{countFormatter.format(classifiedTotal)} classified · {observedDataRates}/{plottedItems.length} DRs · dominant DR{dominantDataRate?.dataRate}</>
          )}
        </div>
      </header>

      <div className="radio-plot-scroll" aria-live="polite">
        <svg
          className="radio-plot"
          style={{ minWidth: `${chartWidth}px` }}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role={selectedItem ? "img" : "group"}
          aria-label={selectedItem
            ? `Vertical bar chart of DR${selectedItem.dataRate} uplink count by AS923 channel`
            : "Vertical bar chart of stored uplink count by AS923 data rate"}
        >
          <CountAxis scale={scale} margin={margin} plotHeight={plotHeight} chartWidth={chartWidth} />

          {selectedItem ? channelSeries.map((channel, index) => {
            const bandX = margin.left + index * bandWidth;
            const centerX = bandX + bandWidth / 2;
            const barX = centerX - barWidth / 2;
            const barHeight = (channel.uplinkCount / scale.maximum) * plotHeight;
            const barY = margin.top + plotHeight - barHeight;
            const share = selectedItem.uplinkCount === 0 ? 0 : channel.uplinkCount / selectedItem.uplinkCount;
            const description = `${channel.label}, ${channel.frequencyLabel}, ${countFormatter.format(channel.uplinkCount)} DR${selectedItem.dataRate} uplinks, ${percentFormatter.format(share)}`;

            return (
              <g className={`radio-channel-group${channel.mapped ? "" : " is-unmapped"}`} key={channel.key}>
                <title>{description}</title>
                {channel.uplinkCount > 0 ? (
                  <rect
                    className="radio-channel-bar"
                    x={barX}
                    y={barY}
                    width={barWidth}
                    height={Math.max(2, barHeight)}
                    rx={2}
                  />
                ) : (
                  <line
                    className="radio-zero-mark"
                    x1={barX}
                    x2={barX + barWidth}
                    y1={margin.top + plotHeight - 1}
                    y2={margin.top + plotHeight - 1}
                  />
                )}
                <text className="radio-bar-value" x={centerX} y={Math.max(29, barY - 8)} textAnchor="middle">
                  {countFormatter.format(channel.uplinkCount)} · {percentFormatter.format(share)}
                </text>
                <text className="radio-x-primary" x={centerX} y={margin.top + plotHeight + 24} textAnchor="middle">
                  {channel.label}
                </text>
                <text className="radio-x-meta" x={centerX} y={margin.top + plotHeight + 42} textAnchor="middle">
                  {channel.frequencyLabel}
                </text>
              </g>
            );
          }) : plottedItems.map((item, index) => {
            const share = item.uplinkCount / classifiedTotal;
            const bandX = margin.left + index * bandWidth;
            const barX = bandX + (bandWidth - barWidth) / 2;
            const barHeight = (item.uplinkCount / scale.maximum) * plotHeight;
            const barY = margin.top + plotHeight - barHeight;
            const centerX = bandX + bandWidth / 2;
            const ariaLabel = `DR${item.dataRate}, SF${item.spreadingFactor}, ${formatBandwidthKHz(item.bandwidth)}, ${countFormatter.format(item.uplinkCount)} uplinks, ${percentFormatter.format(share)}. Select to show channels in this chart.`;

            return (
              <g
                className="radio-dr-group"
                key={item.dataRate}
                role="button"
                tabIndex={0}
                aria-label={ariaLabel}
                onClick={() => setSelectedDataRate(item.dataRate)}
                onKeyDown={(event) => activateDataRate(event, item.dataRate, setSelectedDataRate)}
              >
                <title>{ariaLabel}</title>
                <rect
                  className="radio-bar-hit"
                  x={bandX + 3}
                  y={margin.top - 8}
                  width={bandWidth - 6}
                  height={plotHeight + 58}
                />
                {item.uplinkCount > 0 ? (
                  <rect
                    className="radio-dr-bar"
                    x={barX}
                    y={barY}
                    width={barWidth}
                    height={Math.max(2, barHeight)}
                    rx={2}
                  />
                ) : (
                  <line
                    className="radio-zero-mark"
                    x1={barX}
                    x2={barX + barWidth}
                    y1={margin.top + plotHeight - 1}
                    y2={margin.top + plotHeight - 1}
                  />
                )}
                <text className="radio-bar-value" x={centerX} y={Math.max(29, barY - 8)} textAnchor="middle">
                  {countFormatter.format(item.uplinkCount)} · {percentFormatter.format(share)}
                </text>
                <text className="radio-x-primary" x={centerX} y={margin.top + plotHeight + 24} textAnchor="middle">
                  DR{item.dataRate}
                </text>
                <text className="radio-x-meta" x={centerX} y={margin.top + plotHeight + 42} textAnchor="middle">
                  SF{item.spreadingFactor} / {formatBandwidthKHz(item.bandwidth)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <figcaption className="radio-analysis-footer">
        {selectedItem
          ? `Showing channel occupancy for DR${selectedItem.dataRate} only. Ch0–Ch7 follow the AS_920_923 Malaysia/Singapore uplink plan.${hasUnmappedChannels ? " Amber bars are unmapped or missing RF observations." : ""}`
          : `Counts cover all stored uplinks with a recognized AS923 LoRa data rate. Select a DR to replace this overview with its side-by-side channel distribution.${unclassifiedCount > 0 ? ` ${countFormatter.format(unclassifiedCount)} uplink${unclassifiedCount === 1 ? " was" : "s were"} excluded because SF or bandwidth was missing or unsupported.` : ""}`}
      </figcaption>
    </figure>
  );
}
