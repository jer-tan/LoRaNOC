import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  buildChannelSeries,
  DataRateDistribution,
} from "@/components/devices/DataRateDistribution";
import { AS923_LORA_DATA_RATES } from "@/lib/lorawan/radio";

describe("device data-rate distribution", () => {
  it("renders counts and relative frequency for each AS923 DR", () => {
    const items = AS923_LORA_DATA_RATES.map((definition) => ({
      ...definition,
      uplinkCount: definition.dataRate === 5 ? 3 : definition.dataRate === 4 ? 1 : 0,
      channels: definition.dataRate === 5 ? [
        { channel: 0, frequency: "923200000", uplinkCount: 2 },
        { channel: 1, frequency: "923400000", uplinkCount: 1 },
      ] : [],
    }));

    const html = renderToStaticMarkup(
      <DataRateDistribution items={items} unclassifiedCount={2} />,
    );

    expect(html).toContain("DR5");
    expect(html).toContain("SF7 / 125 kHz");
    expect(html).toContain("75%");
    expect(html).toContain("UPLINKS / COUNT");
    expect(html).toContain('role="button"');
    expect(html).toContain("Select a DR column to inspect its channels in this plot");
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html).not.toContain("radio-drilldown");
    expect(html).toContain("2 uplinks were excluded");
  });

  it("builds a complete configured channel series and preserves unmapped RF counts", () => {
    const item = {
      ...AS923_LORA_DATA_RATES[5],
      uplinkCount: 7,
      channels: [
        { channel: 0, frequency: "923200000", uplinkCount: 4 },
        { channel: 7, frequency: "922000000", uplinkCount: 2 },
        { channel: null, frequency: "921800000", uplinkCount: 1 },
      ],
    };

    const channels = buildChannelSeries(item);

    expect(channels).toHaveLength(9);
    expect(channels[0]).toMatchObject({ label: "Ch0", frequencyLabel: "923.2 MHz", uplinkCount: 4 });
    expect(channels[7]).toMatchObject({ label: "Ch7", frequencyLabel: "922 MHz", uplinkCount: 2 });
    expect(channels[8]).toMatchObject({ label: "Other RF", frequencyLabel: "921.8 MHz", uplinkCount: 1, mapped: false });
  });

  it("explains when no uplinks have classifiable radio metadata", () => {
    const html = renderToStaticMarkup(
      <DataRateDistribution items={[]} unclassifiedCount={1} />,
    );

    expect(html).toContain("No uplinks with complete AS923 data-rate metadata yet");
    expect(html).toContain("1 stored uplink is unclassified");
  });
});
