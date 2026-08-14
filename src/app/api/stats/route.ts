import { getStats } from "@/lib/data/telemetry";
import { requireApiSession, unauthorizedResponse } from "@/lib/require-session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await requireApiSession(request))) return unauthorizedResponse();

  try {
    return Response.json(await getStats());
  } catch {
    return Response.json({ error: "Unable to load statistics" }, { status: 500 });
  }
}
