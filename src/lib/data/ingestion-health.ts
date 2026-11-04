import "server-only";

import { and, asc, gte, lte, max, min, sql } from "drizzle-orm";

import { db } from "@/db";
import { ttnIngestionHourly, ttnUplinks } from "@/db/schema";

export type IngestionOutcome = "accepted" | "duplicates" | "invalid" | "failures";

export interface IngestionCounters {
  accepted: number;
  duplicates: number;
  invalid: number;
  failures: number;
}

export interface IngestionHealthHour {
  bucket: string;
  observedFrom: string | null;
  counts: IngestionCounters | null;
}

export interface IngestionHealthResponse {
  asOf: string;
  windowStart: string;
  observationStartedAt: string | null;
  observedFrom: string | null;
  totals: IngestionCounters | null;
  hours: IngestionHealthHour[];
  countersAvailable: boolean;
  storageAvailable: boolean;
  lastStoredUplinkAt: string | null;
  database: { ready: boolean; checkedAt: string };
}

const HOUR_MS = 3_600_000;
const zeroCounters = (): IngestionCounters => ({ accepted: 0, duplicates: 0, invalid: 0, failures: 0 });

function iso(value: Date | string | null | undefined) {
  return value ? new Date(value).toISOString() : null;
}

export async function recordIngestionOutcome(outcome: IngestionOutcome, now = new Date()): Promise<void> {
  try {
    const bucket = new Date(now);
    bucket.setUTCMinutes(0, 0, 0);
    await db.insert(ttnIngestionHourly).values({
      bucket,
      observedAt: now,
      accepted: outcome === "accepted" ? 1 : 0,
      duplicates: outcome === "duplicates" ? 1 : 0,
      invalid: outcome === "invalid" ? 1 : 0,
      failures: outcome === "failures" ? 1 : 0,
    }).onConflictDoUpdate({
      target: ttnIngestionHourly.bucket,
      set: {
        observedAt: sql`least(${ttnIngestionHourly.observedAt}, ${now})`,
        [outcome]: sql`${ttnIngestionHourly[outcome]} + 1`,
      },
    });
  } catch {
    console.error("[TTN INGESTION]", { event: "metric_write_failed", outcome });
  }
}

export async function getIngestionHealth(asOf = new Date()): Promise<IngestionHealthResponse> {
  const currentHour = new Date(asOf);
  currentHour.setUTCMinutes(0, 0, 0);
  const windowStart = new Date(currentHour.getTime() - 23 * HOUR_MS);
  const [readiness, hourlyResult, observationResult, storageResult] = await Promise.allSettled([
    db.execute(sql`select 1 as ready`),
    db.select().from(ttnIngestionHourly)
      .where(and(gte(ttnIngestionHourly.bucket, windowStart), lte(ttnIngestionHourly.bucket, currentHour)))
      .orderBy(asc(ttnIngestionHourly.bucket)).limit(24),
    db.select({ observationStartedAt: min(ttnIngestionHourly.observedAt) }).from(ttnIngestionHourly)
      .where(lte(ttnIngestionHourly.observedAt, asOf)),
    db.select({ lastStoredUplinkAt: max(ttnUplinks.serverReceivedAt) }).from(ttnUplinks)
      .where(lte(ttnUplinks.serverReceivedAt, asOf)),
  ]);

  const countersAvailable = hourlyResult.status === "fulfilled" && observationResult.status === "fulfilled";
  const storageAvailable = storageResult.status === "fulfilled";
  const observationStartedAt = observationResult.status === "fulfilled"
    ? iso(observationResult.value[0]?.observationStartedAt) : null;
  const observedStart = countersAvailable && observationStartedAt
    ? Math.max(new Date(observationStartedAt).getTime(), windowStart.getTime()) : null;
  const rows = hourlyResult.status === "fulfilled" ? hourlyResult.value : [];
  const byHour = new Map(rows.map((row) => [iso(row.bucket), row]));
  const totals = observedStart === null ? null : zeroCounters();
  const hours = Array.from({ length: 24 }, (_, index): IngestionHealthHour => {
    const start = windowStart.getTime() + index * HOUR_MS;
    const bucket = new Date(start).toISOString();
    if (observedStart === null || observedStart >= start + HOUR_MS) {
      return { bucket, observedFrom: null, counts: null };
    }
    const row = byHour.get(bucket);
    const counts = row ? { accepted: row.accepted, duplicates: row.duplicates, invalid: row.invalid, failures: row.failures } : zeroCounters();
    if (totals) {
      totals.accepted += counts.accepted;
      totals.duplicates += counts.duplicates;
      totals.invalid += counts.invalid;
      totals.failures += counts.failures;
    }
    return { bucket, observedFrom: new Date(Math.max(start, observedStart)).toISOString(), counts };
  });

  if (readiness.status === "rejected" || !countersAvailable || !storageAvailable) {
    console.error("[TTN INGESTION]", {
      event: "health_read_incomplete", databaseReady: readiness.status === "fulfilled", countersAvailable, storageAvailable,
    });
  }

  return {
    asOf: asOf.toISOString(),
    windowStart: windowStart.toISOString(),
    observationStartedAt,
    observedFrom: observedStart === null ? null : new Date(observedStart).toISOString(),
    totals,
    hours,
    countersAvailable,
    storageAvailable,
    lastStoredUplinkAt: storageResult.status === "fulfilled" ? iso(storageResult.value[0]?.lastStoredUplinkAt) : null,
    database: { ready: readiness.status === "fulfilled", checkedAt: asOf.toISOString() },
  };
}
