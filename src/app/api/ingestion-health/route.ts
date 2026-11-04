import { getIngestionHealth } from "@/lib/data/ingestion-health";
import { noStoreJson, operationsRoute } from "@/lib/operations-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return operationsRoute(request, async () => noStoreJson(await getIngestionHealth()));
}
