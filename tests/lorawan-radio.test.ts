import { describe, expect, it } from "vitest";

import {
  deriveAs920923Channel,
  deriveAs923DataRate,
  formatBandwidthKHz,
  formatFrequencyMHz,
} from "@/lib/lorawan/radio";

describe("AS923 radio metadata", () => {
  it.each([
    [12, 125_000, 0],
    [11, 125_000, 1],
    [10, 125_000, 2],
    [9, 125_000, 3],
    [8, 125_000, 4],
    [7, 125_000, 5],
    [7, 250_000, 6],
  ])("maps SF%i at %i Hz to DR%i", (spreadingFactor, bandwidth, dataRate) => {
    expect(deriveAs923DataRate(spreadingFactor, bandwidth)).toBe(dataRate);
  });

  it("does not assign a DR when the modulation is missing or unsupported", () => {
    expect(deriveAs923DataRate(null, 125_000)).toBeNull();
    expect(deriveAs923DataRate(7, null)).toBeNull();
    expect(deriveAs923DataRate(6, 125_000)).toBeNull();
  });

  it.each([
    ["923200000", 0],
    [923_400_000n, 1],
    [922_200_000, 2],
    [922_400_000, 3],
    [922_600_000, 4],
    [922_800_000, 5],
    [923_000_000, 6],
    [922_000_000, 7],
  ])("maps AS_920_923 frequency %s to channel %i", (frequency, channel) => {
    expect(deriveAs920923Channel(frequency)).toBe(channel);
  });

  it("does not invent a channel outside the configured uplink plan", () => {
    expect(deriveAs920923Channel("922100000")).toBeNull();
    expect(deriveAs920923Channel("invalid")).toBeNull();
    expect(deriveAs920923Channel(null)).toBeNull();
  });

  it("formats radio units for compact UI labels", () => {
    expect(formatFrequencyMHz("923200000")).toBe("923.2 MHz");
    expect(formatBandwidthKHz(125_000)).toBe("125 kHz");
  });
});
