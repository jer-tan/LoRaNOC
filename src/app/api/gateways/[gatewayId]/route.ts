import { getGateway, parseGatewayDetailRequest } from "@/lib/data/gateways";
import { noStoreJson, OperationsError, operationsRoute } from "@/lib/operations-http";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ gatewayId: string }> }) {
  return operationsRoute(request, async () => {
    const { gatewayId: key } = await context.params;
    const { gatewayId, query, asOf } = parseGatewayDetailRequest(key, new URL(request.url).searchParams);
    const gateway = await getGateway(gatewayId, asOf, query);
    if (!gateway) throw new OperationsError(404, "gateway-not-found", "No reception has been observed for this gateway before the selected snapshot.");
    return noStoreJson(gateway);
  });
}
