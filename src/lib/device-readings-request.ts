export interface DeviceReadingsRequest {
  deviceId: string;
  applicationId?: string;
  at: string;
  since: string;
  until: string;
  beforeId: string;
  limit: string;
}

export interface DeviceReadingsResult {
  status: number;
  ok: boolean;
  path: string;
  body: string;
}

export function buildDeviceReadingsPath(input: DeviceReadingsRequest) {
  const id = input.deviceId.trim();
  // encodeURIComponent leaves these characters unescaped; escaping them also
  // makes the generated URL safe to paste inside a double-quoted shell string.
  const encodedId = id ? encodeURIComponent(id).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`) : "{deviceId}";
  const query = new URLSearchParams();
  if (input.applicationId !== undefined) query.set("applicationId", input.applicationId.trim());
  for (const key of ["at", "since", "until", "beforeId", "limit"] as const) {
    const value = input[key].trim();
    if (value) query.set(key, value);
  }
  const search = query.toString();
  return `/api/devices/${encodedId}/readings${search ? `?${search}` : ""}`;
}

export async function fetchDeviceReadings(path: string, signal: AbortSignal): Promise<DeviceReadingsResult> {
  const response = await fetch(path, { cache: "no-store", credentials: "same-origin", signal });
  const text = await response.text();
  let body = text;
  try { body = JSON.stringify(JSON.parse(text), null, 2); } catch { /* Keep non-JSON responses visible. */ }
  return { status: response.status, ok: response.ok, path, body: body || "(empty response)" };
}
