export const MAX_UPLINK_EXPORT_ROWS = 10_000;
export const MAX_UPLINK_EXPORT_DURATION_HOURS = 24 * 90;

export const UPLINK_EXPORT_DURATION_OPTIONS = [
  { hours: 1, label: "Last hour" },
  { hours: 6, label: "Last 6 hours" },
  { hours: 24, label: "Last 24 hours" },
  { hours: 24 * 7, label: "Last 7 days" },
  { hours: 24 * 30, label: "Last 30 days" },
  { hours: 24 * 90, label: "Last 90 days" },
] as const;
