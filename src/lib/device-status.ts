export const DEVICE_ONLINE_WINDOW_MS = 5 * 60 * 1000;

export function isDeviceOnline(lastRequestAt: string | null, now = Date.now(), windowMs = DEVICE_ONLINE_WINDOW_MS) {
  if (!lastRequestAt) return false;

  const receivedAt = new Date(lastRequestAt).getTime();
  if (!Number.isFinite(receivedAt)) return false;

  const age = Math.max(0, now - receivedAt);
  return age < windowMs;
}
