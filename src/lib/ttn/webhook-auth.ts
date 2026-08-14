import { createHash, timingSafeEqual } from "node:crypto";

function hash(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

export function isValidWebhookSecret(incoming: string | null, expected: string) {
  if (!incoming) return false;
  return timingSafeEqual(hash(incoming), hash(expected));
}
