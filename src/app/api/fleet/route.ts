import { listFleet, saveInventory } from "@/lib/data/fleet";
import { boundedJson, noStoreJson, operationsRoute } from "@/lib/operations-http";
import { fleetQuerySchema, inventoryInputSchema, parseOperationsQuery } from "@/lib/operations-validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return operationsRoute(request, async () => noStoreJson(await listFleet(parseOperationsQuery(new URL(request.url).searchParams, fleetQuerySchema))));
}

export async function POST(request: Request) {
  return operationsRoute(request, async () => noStoreJson(await saveInventory(inventoryInputSchema.parse(await boundedJson(request))), { status: 201 }), true);
}
