import { listDevices } from "@/lib/data/telemetry";
import { requireDeviceRead } from "@/lib/device-api-auth";
import { unauthorizedResponse } from "@/lib/require-session";
import { deviceListQuerySchema } from "@/lib/ttn/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    if (!(await requireDeviceRead(request))) return unauthorizedResponse();
    const url = new URL(request.url);
    const parsed = deviceListQuerySchema.safeParse(Object.fromEntries(url.searchParams));
    if (!parsed.success) return Response.json({ error: "Invalid query parameters" }, { status: 400 });
    return Response.json({ devices: await listDevices(parsed.data.search) });
  } catch {
    return Response.json({ error: "Unable to load devices" }, { status: 500 });
  }
}
