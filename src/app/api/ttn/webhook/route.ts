import { eq } from "drizzle-orm";
import { ZodError } from "zod";

import { db } from "@/db";
import { ttnGatewayReceptions, ttnUplinks } from "@/db/schema";
import { recordIngestionOutcome } from "@/lib/data/ingestion-health";
import { getServerEnv } from "@/lib/env";
import { parseTTNUplink } from "@/lib/ttn/parser";
import { isValidWebhookSecret } from "@/lib/ttn/webhook-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_048_576;

function validationIssues(error: unknown) {
  if (!(error instanceof ZodError)) return null;

  return error.issues.slice(0, 10).map((issue) => ({
    field: issue.path.map(String).join(".") || "<root>",
    message: issue.message,
  }));
}

export async function POST(request: Request) {
  const expectedSecret = getServerEnv().TTN_WEBHOOK_SECRET;
  const incomingSecret = request.headers.get("x-ttn-webhook-secret");

  if (!isValidWebhookSecret(incomingSecret, expectedSecret)) {
    console.warn("[TTN UPLINK]", { event: "authentication_rejected" });
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    await recordIngestionOutcome("invalid");
    return Response.json({ error: "Payload too large" }, { status: 413 });
  }

  let raw: unknown;
  try {
    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
      await recordIngestionOutcome("invalid");
      return Response.json({ error: "Payload too large" }, { status: 413 });
    }
    raw = JSON.parse(body);
  } catch {
    await recordIngestionOutcome("invalid");
    return Response.json({ error: "Malformed JSON" }, { status: 400 });
  }

  let parsed;
  try {
    parsed = parseTTNUplink(raw);
  } catch (error) {
    const issues = validationIssues(error);
    console.warn("[TTN UPLINK]", { event: "validation_failed", issues: issues ?? [] });
    await recordIngestionOutcome("invalid");

    return Response.json(
      {
        error: "Invalid TTN uplink",
        ...(issues ? { issues } : {}),
      },
      { status: 400 },
    );
  }

  try {
    const now = new Date();
    const inserted = await db
      .insert(ttnUplinks)
      .values({
        deduplicationId: parsed.deduplicationId,
        deviceId: parsed.deviceId,
        applicationId: parsed.applicationId,
        devEui: parsed.devEui,
        receivedAt: parsed.receivedAt,
        serverReceivedAt: now,
        fPort: parsed.fPort,
        fCnt: parsed.fCnt,
        frmPayload: parsed.frmPayload,
        decodedPayload: parsed.decodedPayload,
        rawPayload: parsed.rawPayload,
        gatewayId: parsed.gatewayId,
        rssi: parsed.rssi,
        snr: parsed.snr,
        frequency: parsed.frequency,
        spreadingFactor: parsed.spreadingFactor,
        bandwidth: parsed.bandwidth,
        consumedAirtime: parsed.consumedAirtime,
      })
      .onConflictDoNothing({ target: ttnUplinks.deduplicationId })
      .returning({ id: ttnUplinks.id });

    let uplinkId = inserted[0]?.id;
    if (!uplinkId) {
      const [existing] = await db
        .select({ id: ttnUplinks.id })
        .from(ttnUplinks)
        .where(eq(ttnUplinks.deduplicationId, parsed.deduplicationId))
        .limit(1);
      uplinkId = existing?.id;
    }

    if (uplinkId && parsed.gatewayReceptions.length > 0) {
      await db
        .insert(ttnGatewayReceptions)
        .values(
          parsed.gatewayReceptions.map((gateway, receptionIndex) => ({
          uplinkId,
          receptionIndex,
          gatewayId: gateway.gatewayId,
          rssi: gateway.rssi,
          channelRssi: gateway.channelRssi,
          snr: gateway.snr,
          receivedAt: gateway.receivedAt,
          rawMetadata: gateway.rawMetadata,
          })),
        )
        .onConflictDoNothing({
          target: [ttnGatewayReceptions.uplinkId, ttnGatewayReceptions.receptionIndex],
        });
    }

    const outcome = inserted[0]?.id ? "accepted" : "duplicates";
    console.info("[TTN UPLINK]", { event: "delivery_stored", outcome });
    await recordIngestionOutcome(outcome);
    return Response.json({ success: true });
  } catch {
    console.error("[TTN UPLINK]", { event: "persistence_failed" });
    await recordIngestionOutcome("failures");
    return Response.json({ error: "Unable to store uplink" }, { status: 500 });
  }
}
