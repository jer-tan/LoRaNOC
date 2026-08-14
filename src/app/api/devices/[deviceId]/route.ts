import { getDeviceDetail } from "@/lib/data/telemetry";
import { requireApiSession, unauthorizedResponse } from "@/lib/require-session";
import { deviceIdSchema } from "@/lib/ttn/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ deviceId: string }> }) {
  if (!(await requireApiSession(request))) return unauthorizedResponse();

  const { deviceId } = await context.params;
  const parsed = deviceIdSchema.safeParse(deviceId);
  if (!parsed.success) return Response.json({ error: "Invalid device ID" }, { status: 400 });

  try {
    const device = await getDeviceDetail(parsed.data);
    if (!device) return Response.json({ error: "Device not found" }, { status: 404 });
    return Response.json(device);
  } catch {
    return Response.json({ error: "Unable to load device" }, { status: 500 });
  }
}
