import { listUplinks } from "@/lib/data/telemetry";
import { requireApiSession, unauthorizedResponse } from "@/lib/require-session";
import { uplinkListQuerySchema } from "@/lib/ttn/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await requireApiSession(request))) return unauthorizedResponse();

  const url = new URL(request.url);
  const parsed = uplinkListQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return Response.json({ error: "Invalid query parameters" }, { status: 400 });
  }

  try {
    return Response.json(await listUplinks(parsed.data));
  } catch {
    return Response.json({ error: "Unable to load uplinks" }, { status: 500 });
  }
}
