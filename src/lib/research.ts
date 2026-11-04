import { z } from "zod";

import { getSensorReadings, SENSOR_FIELDS } from "@/lib/formatters/sensors";
import type { DeviceIdentity } from "@/lib/operations-types";

export const RESEARCH_SOURCE_LIMIT = 10000;
export const RESEARCH_MAX_DAYS = 31;
export const RESEARCH_DEVICE_CHOICE_LIMIT = 1000;
export const RESEARCH_METRICS = Object.entries(SENSOR_FIELDS).flatMap(([key, field]) =>
  field.unit === null ? [] : [{ key, label: field.label, unit: field.unit }],
);

export interface ResearchSelection {
  devices: DeviceIdentity[];
  metric: string;
  since: string;
  until: string;
}

export interface ResearchDeviceChoice extends DeviceIdentity {
  key: string;
  inventory: { displayName: string; site: string } | null;
}

export interface ResearchDevice extends DeviceIdentity {
  displayName: string;
  site: string;
  expectedIntervalSeconds: number | null;
  registeredAt: string | null;
}

export interface ResearchSourceRow extends DeviceIdentity {
  id: string;
  receivedAt: string;
  serverReceivedAt: string;
  decodedPayload: unknown;
}

export type ResearchValidity = "valid" | "validity_unspecified" | "invalid" | "missing";
export type ResearchValidityCounts = Record<ResearchValidity, number>;

export interface ResearchStatistics {
  count: number;
  min: number | null;
  mean: number | null;
  max: number | null;
}

export interface ResearchBucket extends ResearchStatistics {
  bucket: string;
  receivedUplinks: number;
}

export interface ResearchCoverage {
  since: string;
  until: string;
  expectedIntervalSeconds: number;
  expectedSlots: number;
  receivedSlots: number;
  validSlots: number;
  unspecifiedSlots: number;
  receivedFraction: number | null;
  validFraction: number | null;
}

export interface ResearchDeviceSummary extends ResearchDevice {
  key: string;
  receivedUplinks: number;
  statistics: ResearchStatistics;
  validity: ResearchValidityCounts;
  coverage: ResearchCoverage | null;
  hourly: ResearchBucket[];
  daily: ResearchBucket[];
}

export interface ResearchMeasurement extends DeviceIdentity {
  uplinkId: string;
  site: string;
  receivedAt: string;
  serverReceivedAt: string;
  value: number | null;
  validity: ResearchValidity;
}

export interface ResearchResponse {
  asOf: string;
  selection: ResearchSelection;
  metric: { key: string; label: string; unit: string };
  sourceCount: number;
  devices: ResearchDeviceSummary[];
  measurements: ResearchMeasurement[];
}

export class ResearchError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

const isoTimestamp = z.iso.datetime({ offset: true });
const identityKey = (identity: DeviceIdentity) => JSON.stringify([identity.applicationId || "", identity.deviceId]);

function invalidSelection(detail = "Choose scoped devices, a recognized measurement, and valid ISO timestamps."): never {
  throw new ResearchError(400, "invalid-research-selection", detail);
}

export function validateResearchSelection(input: ResearchSelection): ResearchSelection {
  if (!input || !Array.isArray(input.devices) || input.devices.length === 0) invalidSelection("Choose at least one device.");
  if (input.devices.length > 4) throw new ResearchError(422, "research-device-limit", "Compare up to four devices at a time.");
  const devices = input.devices.map((identity) => {
    if (!identity || (identity.applicationId !== null && typeof identity.applicationId !== "string") || typeof identity.deviceId !== "string") invalidSelection();
    const applicationId = identity.applicationId || "";
    const deviceId = identity.deviceId;
    if (!deviceId || deviceId.length > 255 || applicationId.length > 255
      || deviceId.trim() !== deviceId || applicationId.trim() !== applicationId
      || /[\u0000-\u001f\u007f]/.test(deviceId + applicationId)) invalidSelection();
    return { applicationId: applicationId || null, deviceId };
  });
  if (new Set(devices.map(identityKey)).size !== devices.length) invalidSelection("Choose each device only once.");
  if (!RESEARCH_METRICS.some(({ key }) => key === input.metric)) invalidSelection("Choose a recognized numerical measurement.");
  if (!isoTimestamp.safeParse(input.since).success || !isoTimestamp.safeParse(input.until).success) invalidSelection();
  const start = Date.parse(input.since);
  const end = Date.parse(input.until);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) invalidSelection("The start must be earlier than the end.");
  if (end - start > RESEARCH_MAX_DAYS * 86400000) throw new ResearchError(422, "research-range-limit", "Choose a range of 31 days or less.");
  return { devices, metric: input.metric, since: new Date(start).toISOString(), until: new Date(end).toISOString() };
}

export function parseResearchQuery(params: URLSearchParams): ResearchSelection {
  for (const key of params.keys()) if (!["device", "metric", "since", "until"].includes(key)) invalidSelection("Remove unsupported research filters.");
  for (const key of ["metric", "since", "until"]) if (params.getAll(key).length !== 1) invalidSelection();
  const devices = params.getAll("device").map((encoded) => {
    let value: unknown;
    try { value = JSON.parse(encoded); } catch { invalidSelection(); }
    if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== "string" || typeof value[1] !== "string") invalidSelection();
    return { applicationId: value[0] || null, deviceId: value[1] };
  });
  return validateResearchSelection({ devices, metric: params.get("metric")!, since: params.get("since")!, until: params.get("until")! });
}

export function researchQueryString(selection: ResearchSelection): string {
  const params = new URLSearchParams({ metric: selection.metric, since: selection.since, until: selection.until });
  for (const device of selection.devices) params.append("device", identityKey(device));
  return params.toString();
}

function statistics(values: number[]): ResearchStatistics {
  if (!values.length) return { count: 0, min: null, mean: null, max: null };
  let min = values[0], max = values[0], mean = 0;
  values.forEach((value, index) => {
    min = Math.min(min, value);
    max = Math.max(max, value);
    mean = mean * (index / (index + 1)) + value / (index + 1);
  });
  return { count: values.length, min, mean, max };
}

function selectedMeasurement(payload: unknown, metric: string): Pick<ResearchMeasurement, "value" | "validity"> {
  const readings = getSensorReadings(payload);
  const reading = readings.find(({ key }) => key === metric);
  const outer = record(payload);
  const decoded = outer && Object.hasOwn(outer, "decoded_payload") ? record(outer.decoded_payload) : outer;
  const sensor = metric.split(".")[0];
  const validityKey = sensor === "wind" ? "wind_speed" : sensor;
  // A failed sensor may omit the selected field, including legacy flat fields.
  // Read only that sensor's declared flag; similarly named fields are unrelated.
  if (reading?.valid === false || record(decoded?.valid)?.[validityKey] === false) return { value: null, validity: "invalid" };
  if (!reading || typeof reading.value !== "number" || !Number.isFinite(reading.value)) return { value: null, validity: "missing" };
  return { value: reading.value, validity: reading.valid === true ? "valid" : "validity_unspecified" };
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function buckets(rows: ResearchMeasurement[], since: number, until: number, daily: boolean): ResearchBucket[] {
  const width = daily ? 86400000 : 3600000;
  const groups = new Map<number, { values: number[]; receivedUplinks: number }>();
  for (let time = Math.floor(since / width) * width; time < until; time += width) groups.set(time, { values: [], receivedUplinks: 0 });
  for (const row of rows) {
    const group = groups.get(Math.floor(Date.parse(row.receivedAt) / width) * width)!;
    group.receivedUplinks++;
    if (row.value !== null) group.values.push(row.value);
  }
  return [...groups].map(([time, group]) => ({
    bucket: daily ? new Date(time).toISOString().slice(0, 10) : new Date(time).toISOString(),
    receivedUplinks: group.receivedUplinks,
    ...statistics(group.values),
  }));
}

function coverage(rows: ResearchMeasurement[], device: ResearchDevice, since: number, until: number): ResearchCoverage | null {
  if (!device.expectedIntervalSeconds || !device.registeredAt) return null;
  const start = Math.max(since, Date.parse(device.registeredAt));
  if (!Number.isFinite(start)) return null;
  const width = device.expectedIntervalSeconds * 1000;
  const expectedSlots = Math.max(0, Math.ceil((until - start) / width));
  const received = new Set<number>(), valid = new Set<number>(), unspecified = new Set<number>();
  for (const row of rows) {
    const time = Date.parse(row.receivedAt);
    if (time < start || time >= until) continue;
    const slot = Math.floor((time - start) / width);
    received.add(slot);
    if (row.validity === "valid") valid.add(slot);
    if (row.validity === "validity_unspecified") unspecified.add(slot);
  }
  return {
    since: new Date(Math.min(start, until)).toISOString(), until: new Date(until).toISOString(),
    expectedIntervalSeconds: device.expectedIntervalSeconds, expectedSlots,
    receivedSlots: received.size, validSlots: valid.size, unspecifiedSlots: unspecified.size,
    receivedFraction: expectedSlots ? received.size / expectedSlots : null,
    validFraction: expectedSlots ? valid.size / expectedSlots : null,
  };
}

export function analyzeResearch(input: ResearchSelection, sources: ResearchSourceRow[], metadata: ResearchDevice[], asOf = new Date()): ResearchResponse {
  const selection = validateResearchSelection(input);
  const since = Date.parse(selection.since), until = Date.parse(selection.until);
  const selectedKeys = new Set(selection.devices.map(identityKey));
  const rows = sources.filter((source) => selectedKeys.has(identityKey(source))
    && Date.parse(source.receivedAt) >= since && Date.parse(source.receivedAt) < until);
  if (rows.length > RESEARCH_SOURCE_LIMIT) throw new ResearchError(422, "research-source-limit", "This selection exceeds 10,000 uplinks. Choose fewer devices or a shorter range.");
  rows.sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt) || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const deviceMetadata = new Map(metadata.map((device) => [identityKey(device), device]));
  const measurements = rows.map((row): ResearchMeasurement => ({
    applicationId: row.applicationId || null, deviceId: row.deviceId, uplinkId: row.id,
    site: deviceMetadata.get(identityKey(row))?.site ?? "",
    receivedAt: new Date(row.receivedAt).toISOString(), serverReceivedAt: new Date(row.serverReceivedAt).toISOString(),
    ...selectedMeasurement(row.decodedPayload, selection.metric),
  }));
  const devices = selection.devices.map((identity): ResearchDeviceSummary => {
    const key = identityKey(identity);
    const device = deviceMetadata.get(key) ?? { ...identity, displayName: "", site: "", expectedIntervalSeconds: null, registeredAt: null };
    const deviceRows = measurements.filter((row) => identityKey(row) === key);
    const validity: ResearchValidityCounts = { valid: 0, validity_unspecified: 0, invalid: 0, missing: 0 };
    for (const row of deviceRows) validity[row.validity]++;
    return {
      ...device, key, receivedUplinks: deviceRows.length,
      statistics: statistics(deviceRows.flatMap(({ value }) => value === null ? [] : [value])), validity,
      coverage: coverage(deviceRows, device, since, until),
      hourly: buckets(deviceRows, since, until, false), daily: buckets(deviceRows, since, until, true),
    };
  });
  return { asOf: asOf.toISOString(), selection, metric: RESEARCH_METRICS.find(({ key }) => key === selection.metric)!, sourceCount: rows.length, devices, measurements };
}

function csvText(value: string): string {
  const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildResearchCsv(result: ResearchResponse): string {
  const header = ["application_id", "device_id", "site", "received_at_utc", "application_received_at_utc", "measurement_key", "measurement_label", "unit", "value", "validity"];
  const lines = [header.map(csvText).join(",")];
  for (const row of result.measurements) {
    const cells = [row.applicationId || "", row.deviceId, row.site, row.receivedAt, row.serverReceivedAt, result.metric.key, result.metric.label, result.metric.unit];
    lines.push([...cells.map(csvText), row.value === null ? "" : String(row.value), csvText(row.validity)].join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
