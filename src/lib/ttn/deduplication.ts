import { createHash } from "node:crypto";

import type { ValidatedTTNUplink } from "@/lib/ttn/validation";

function digest(parts: Array<string | number | undefined | null>) {
  return createHash("sha256")
    .update(parts.map((part) => String(part ?? "")).join("\u001f"))
    .digest("hex");
}

export function createDeduplicationId(payload: ValidatedTTNUplink) {
  const deviceId = payload.end_device_ids.device_id;
  const applicationId = payload.end_device_ids.application_ids?.application_id;
  const correlationIds = [...new Set(payload.correlation_ids ?? [])].sort();

  if (correlationIds.length > 0) {
    return `correlation:${digest(["v1", applicationId, deviceId, ...correlationIds])}`;
  }

  return `fallback:${digest([
    "v1",
    applicationId,
    deviceId,
    payload.uplink_message.f_cnt,
    payload.received_at,
    payload.uplink_message.frm_payload,
  ])}`;
}
