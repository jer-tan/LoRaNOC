import { listGateways, parseGatewayListRequest } from "@/lib/data/gateways";
import { noStoreJson, operationsRoute } from "@/lib/operations-http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return operationsRoute(request, async () => {
    const { query, asOf } = parseGatewayListRequest(new URL(request.url).searchParams);
    return noStoreJson(await listGateways(query, asOf));
  });
}
