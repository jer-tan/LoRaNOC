import { getUplinkDetail } from "@/lib/data/telemetry";
import { requireApiSession, unauthorizedResponse } from "@/lib/require-session";
import { uplinkIdSchema } from "@/lib/ttn/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await requireApiSession(request))) return unauthorizedResponse();

  const { id } = await context.params;
  const parsed = uplinkIdSchema.safeParse(id);
  if (!parsed.success) return Response.json({ error: "Invalid uplink ID" }, { status: 400 });

  try {
    const uplink = await getUplinkDetail(parsed.data);
    if (!uplink) return Response.json({ error: "Uplink not found" }, { status: 404 });
    return Response.json(uplink);
  } catch {
    return Response.json({ error: "Unable to load uplink" }, { status: 500 });
  }
}
