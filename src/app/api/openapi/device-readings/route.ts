import { readFile } from "node:fs/promises";
import path from "node:path";

import { requireApiSession, unauthorizedResponse } from "@/lib/require-session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!(await requireApiSession(request))) return unauthorizedResponse();

  try {
    const spec = await readFile(path.join(process.cwd(), "docs/device-readings.openapi.yml"), "utf8");
    return new Response(spec, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Type": "application/yaml; charset=utf-8",
        "Content-Disposition": 'attachment; filename="device-readings.openapi.yml"',
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json({ error: "Unable to load the OpenAPI contract" }, { status: 500 });
  }
}
