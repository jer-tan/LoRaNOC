import { listAlerts } from "@/lib/data/fleet";
import { noStoreJson, operationsRoute } from "@/lib/operations-http";
import { alertQuerySchema, parseOperationsQuery } from "@/lib/operations-validation";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return operationsRoute(request, async () => noStoreJson(await listAlerts(parseOperationsQuery(new URL(request.url).searchParams, alertQuerySchema))));
}
