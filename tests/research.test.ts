import { describe, expect, it } from "vitest";

import {
  analyzeResearch,
  buildResearchCsv,
  parseResearchQuery,
  ResearchError,
  type ResearchDevice,
  type ResearchSelection,
  type ResearchSourceRow,
} from "@/lib/research";

const selection: ResearchSelection = {
  devices: [{ applicationId: "weather", deviceId: "node-1" }],
  metric: "bme280.temperature_c",
  since: "2026-11-01T23:00:00.000Z",
  until: "2026-11-02T02:00:00.000Z",
};
const device: ResearchDevice = {
  applicationId: "weather", deviceId: "node-1", displayName: "Roof", site: "FCRI",
  expectedIntervalSeconds: 3600, registeredAt: "2026-11-01T23:00:00.000Z",
};
function row(id: string, receivedAt: string, decodedPayload: unknown, applicationId: string | null = "weather"): ResearchSourceRow {
  return { id, receivedAt, serverReceivedAt: receivedAt, decodedPayload, applicationId, deviceId: "node-1" };
}
function query() {
  return new URLSearchParams({ device: '["weather","node-1"]', metric: selection.metric, since: selection.since, until: selection.until });
}

describe("research source analysis", () => {
  it("retains zero, excludes explicit invalidity, and distinguishes absent and unspecified validity", () => {
    const result = analyzeResearch(selection, [
      row("1", "2026-11-01T23:05:00Z", { bme280: { temperature_c: 0 }, valid: { bme280: true } }),
      row("2", "2026-11-01T23:06:00Z", { bme280: { temperature_c: 20 } }),
      row("3", "2026-11-02T00:01:00Z", { bme280: { temperature_c: 99 }, valid: { bme280: false } }),
      row("4", "2026-11-02T00:02:00Z", {}),
      row("5", "2026-11-02T01:02:00Z", { valid: { bme280: false } }),
    ], [device], new Date("2026-11-03T00:00:00Z"));

    expect(result.devices[0]).toMatchObject({
      receivedUplinks: 5, statistics: { count: 2, min: 0, mean: 10, max: 20 },
      validity: { valid: 1, validity_unspecified: 1, invalid: 2, missing: 1 },
    });
    expect(result.measurements.map(({ value, validity }) => [value, validity])).toEqual([
      [0, "valid"], [20, "validity_unspecified"], [null, "invalid"], [null, "missing"], [null, "invalid"],
    ]);
  });

  it("creates every UTC hour including missing buckets and groups summaries at UTC midnight", () => {
    const result = analyzeResearch(selection, [
      row("1", "2026-11-02T07:30:00+08:00", { bme280: { temperature_c: 0 } }),
      row("2", "2026-11-02T09:30:00+08:00", { bme280: { temperature_c: 8 } }),
    ], [device]);
    expect(result.devices[0].hourly.map(({ bucket, count, mean }) => [bucket, count, mean])).toEqual([
      ["2026-11-01T23:00:00.000Z", 1, 0],
      ["2026-11-02T00:00:00.000Z", 0, null],
      ["2026-11-02T01:00:00.000Z", 1, 8],
    ]);
    expect(result.devices[0].daily.map(({ bucket, count, mean }) => [bucket, count, mean])).toEqual([
      ["2026-11-01", 1, 0], ["2026-11-02", 1, 8],
    ]);
  });

  it("counts occupied slots once and keeps unknown validity out of confirmed-valid coverage", () => {
    const result = analyzeResearch(selection, [
      row("1", "2026-11-01T23:01:00Z", { bme280: { temperature_c: 0 }, valid: { bme280: true } }),
      row("2", "2026-11-01T23:02:00Z", { bme280: { temperature_c: 1 }, valid: { bme280: true } }),
      row("3", "2026-11-02T00:01:00Z", { bme280: { temperature_c: 2 } }),
      row("4", "2026-11-02T01:01:00Z", { valid: { bme280: false } }),
    ], [device]);
    expect(result.devices[0].coverage).toMatchObject({
      expectedSlots: 3, receivedSlots: 3, validSlots: 1, unspecifiedSlots: 1,
      receivedFraction: 1, validFraction: 1 / 3,
    });
  });

  it("does not estimate completeness for unconfigured devices or before registration", () => {
    const result = analyzeResearch(selection, [
      row("1", "2026-11-01T23:10:00Z", { bme280: { temperature_c: 1 }, valid: { bme280: true } }),
      row("2", "2026-11-02T01:10:00Z", { bme280: { temperature_c: 2 }, valid: { bme280: true } }),
    ], [{ ...device, registeredAt: "2026-11-02T01:00:00Z" }]);
    expect(result.devices[0].receivedUplinks).toBe(2);
    expect(result.devices[0].coverage).toMatchObject({ since: "2026-11-02T01:00:00.000Z", expectedSlots: 1, receivedSlots: 1, validSlots: 1 });
    expect(analyzeResearch(selection, [], []).devices[0].coverage).toBeNull();
    expect(analyzeResearch(selection, [], [{ ...device, registeredAt: selection.until }]).devices[0].coverage).toMatchObject({ expectedSlots: 0, validFraction: null });
  });

  it("isolates identical device names across applications and uses a half-open shared window", () => {
    const scoped = { ...selection, devices: [...selection.devices, { applicationId: null, deviceId: "node-1" }] };
    const result = analyzeResearch(scoped, [
      row("1", selection.since, { bme280: { temperature_c: 1 } }),
      row("2", selection.since, { bme280: { temperature_c: 2 } }, null),
      row("3", selection.since, { bme280: { temperature_c: 3 } }, "other"),
      row("4", selection.until, { bme280: { temperature_c: 4 } }),
    ], [device]);
    expect(result.devices.map(({ statistics }) => statistics.mean)).toEqual([1, 2]);
    expect(result.sourceCount).toBe(2);
  });

  it("excludes missing siblings of an explicitly invalid sensor even when another sibling exists", () => {
    const result = analyzeResearch(selection, [row("1", selection.since, { bme280: { pressure_hpa: 1000 }, valid: { bme280: false } })], [device]);
    expect(result.measurements[0]).toMatchObject({ value: null, validity: "invalid" });
  });

  it("preserves explicit invalidity of an absent legacy field without borrowing another field's validity", () => {
    const legacy = { ...selection, metric: "temperature" };
    const result = analyzeResearch(legacy, [
      row("1", selection.since, { valid: { temperature: false } }),
      row("2", selection.since, { temperature: 0, temperature_extra: 9, valid: { temperature_extra: false } }),
    ], [device]);
    expect(result.measurements.map(({ value, validity }) => [value, validity])).toEqual([
      [null, "invalid"], [0, "validity_unspecified"],
    ]);
  });

  it("rejects source overflow rather than returning partial results", () => {
    const rows = Array.from({ length: 10001 }, (_, index) => row(String(index), selection.since, {}));
    expect(() => analyzeResearch(selection, rows, [device])).toThrowError(expect.objectContaining({ status: 422, code: "research-source-limit" }));
  });
});

describe("research selections", () => {
  it("requires explicit scoped identities and normalizes ISO timestamps to UTC", () => {
    const params = query();
    params.append("device", '["","node-1"]');
    params.set("since", "2026-11-02T07:00:00+08:00");
    expect(parseResearchQuery(params)).toEqual({ ...selection, devices: [...selection.devices, { applicationId: null, deviceId: "node-1" }] });
  });

  it.each([
    ["metric", "ds3231.rtc_datetime_myt"], ["metric", "unknown"], ["since", "2026-02-30T00:00:00Z"],
    ["since", "not-a-date"], ["since", selection.until], ["until", selection.since],
    ["device", '"node-1"'], ["device", '["weather",""]'], ["device", '[null,"node-1"]'],
    ["device", '["weather","node-1","extra"]'], ["device", '["weather"," node-1 "]'], ["unexpected", "1"], ["__proto__", "ignored"],
  ])("rejects malformed or unsupported selection %s=%s", (key, value) => {
    const params = query(); params.set(key, value);
    expect(() => parseResearchQuery(params)).toThrow(ResearchError);
  });

  it("rejects duplicate scalar filters and duplicate identities", () => {
    const params = query(); params.append("metric", "temperature");
    expect(() => parseResearchQuery(params)).toThrowError(expect.objectContaining({ status: 400 }));
    const duplicated = query(); duplicated.append("device", '["weather","node-1"]');
    expect(() => parseResearchQuery(duplicated)).toThrowError(expect.objectContaining({ status: 400 }));
  });

  it("requires at least one device and rejects more than four or more than 31 days with 422", () => {
    const none = query(); none.delete("device");
    expect(() => parseResearchQuery(none)).toThrowError(expect.objectContaining({ status: 400 }));
    const tooMany = query();
    for (let i = 2; i <= 5; i++) tooMany.append("device", JSON.stringify(["weather", `node-${i}`]));
    expect(() => parseResearchQuery(tooMany)).toThrowError(expect.objectContaining({ status: 422 }));
    const long = query(); long.set("until", "2026-12-03T23:00:00Z");
    expect(() => parseResearchQuery(long)).toThrowError(expect.objectContaining({ status: 422 }));
    long.set("until", "2026-12-02T23:00:00Z");
    expect(parseResearchQuery(long).until).toBe("2026-12-02T23:00:00.000Z");
  });
});

describe("research CSV", () => {
  it("exports UTC timestamps, zero and missing validity with quoted and formula-safe text", () => {
    const result = analyzeResearch(selection, [
      row("1", "2026-11-02T07:00:00+08:00", { bme280: { temperature_c: 0 }, valid: { bme280: true } }),
      row("2", "2026-11-02T00:00:00Z", { valid: { bme280: false } }),
      row("3", "2026-11-02T01:00:00Z", {}),
    ], [{ ...device, site: '=SUM(1,2) "roof"\nsite' }]);
    const csv = buildResearchCsv(result);
    expect(csv.split("\r\n")[0]).toBe('"application_id","device_id","site","received_at_utc","application_received_at_utc","measurement_key","measurement_label","unit","value","validity"');
    expect(csv).toContain('"\'=SUM(1,2) ""roof""\nsite"');
    expect(csv).toContain('"2026-11-01T23:00:00.000Z","2026-11-01T23:00:00.000Z"');
    expect(csv).toContain('"°C",0,"valid"');
    expect(csv).toContain('"°C",,"invalid"');
    expect(csv).toContain('"°C",,"missing"');
  });

  it("neutralizes formulas after leading whitespace without changing numerical negative values", () => {
    const result = analyzeResearch(selection, [row("1", selection.since, { bme280: { temperature_c: -2 } })], [{ ...device, site: " \t@SUM(1)" }]);
    const csv = buildResearchCsv(result);
    expect(csv).toContain('"\' \t@SUM(1)"');
    expect(csv).toContain('"°C",-2,"validity_unspecified"');
  });
});
