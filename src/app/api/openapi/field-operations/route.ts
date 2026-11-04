import { readFile } from "node:fs/promises";
import path from "node:path";

import { operationsRoute } from "@/lib/operations-http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return operationsRoute(request, async () => {
    const spec = await readFile(path.join(process.cwd(), "docs/field-operations.openapi.yml"), "utf8");
    return new Response(spec, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Type": "application/yaml; charset=utf-8",
        "Content-Disposition": 'attachment; filename="field-operations.openapi.yml"',
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
