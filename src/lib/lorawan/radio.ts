export interface As923DataRateDefinition {
  dataRate: number;
  spreadingFactor: number;
  bandwidth: number;
}

export interface As920923UplinkChannelDefinition {
  channel: number;
  frequency: bigint;
}

export const AS923_LORA_DATA_RATES: readonly As923DataRateDefinition[] = [
  { dataRate: 0, spreadingFactor: 12, bandwidth: 125_000 },
  { dataRate: 1, spreadingFactor: 11, bandwidth: 125_000 },
  { dataRate: 2, spreadingFactor: 10, bandwidth: 125_000 },
  { dataRate: 3, spreadingFactor: 9, bandwidth: 125_000 },
  { dataRate: 4, spreadingFactor: 8, bandwidth: 125_000 },
  { dataRate: 5, spreadingFactor: 7, bandwidth: 125_000 },
  { dataRate: 6, spreadingFactor: 7, bandwidth: 250_000 },
] as const;

// Channel order from The Things Stack's AS_920_923 frequency plan for
// Malaysia and Singapore. Only explicit multi-SF uplink channels are mapped.
export const AS920923_UPLINK_CHANNELS: readonly As920923UplinkChannelDefinition[] = [
  { channel: 0, frequency: 923_200_000n },
  { channel: 1, frequency: 923_400_000n },
  { channel: 2, frequency: 922_200_000n },
  { channel: 3, frequency: 922_400_000n },
  { channel: 4, frequency: 922_600_000n },
  { channel: 5, frequency: 922_800_000n },
  { channel: 6, frequency: 923_000_000n },
  { channel: 7, frequency: 922_000_000n },
] as const;

export function deriveAs923DataRate(
  spreadingFactor: number | null | undefined,
  bandwidth: number | null | undefined,
) {
  if (spreadingFactor === null || spreadingFactor === undefined || bandwidth === null || bandwidth === undefined) {
    return null;
  }

  return AS923_LORA_DATA_RATES.find(
    (definition) => definition.spreadingFactor === spreadingFactor && definition.bandwidth === bandwidth,
  )?.dataRate ?? null;
}

export function deriveAs920923Channel(
  frequency: bigint | number | string | null | undefined,
) {
  if (frequency === null || frequency === undefined) return null;

  let normalized: bigint;
  try {
    normalized = BigInt(frequency);
  } catch {
    return null;
  }

  return AS920923_UPLINK_CHANNELS.find(
    (definition) => definition.frequency === normalized,
  )?.channel ?? null;
}

export function formatFrequencyMHz(frequency: bigint | number | string | null | undefined) {
  if (frequency === null || frequency === undefined) return null;
  const hertz = Number(frequency);
  if (!Number.isFinite(hertz)) return null;
  return `${new Intl.NumberFormat("en", { maximumFractionDigits: 3 }).format(hertz / 1_000_000)} MHz`;
}

export function formatBandwidthKHz(bandwidth: number | null | undefined) {
  if (bandwidth === null || bandwidth === undefined || !Number.isFinite(bandwidth)) return null;
  return `${new Intl.NumberFormat("en", { maximumFractionDigits: 3 }).format(bandwidth / 1_000)} kHz`;
}
