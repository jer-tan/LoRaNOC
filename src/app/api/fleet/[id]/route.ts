import { z } from "zod";
import { saveInventory } from "@/lib/data/fleet";
import { boundedJson, noStoreJson, operationsRoute } from "@/lib/operations-http";
import { inventoryInputSchema } from "@/lib/operations-validation";

export const dynamic = "force-dynamic";
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return operationsRoute(request, async () => {
    const id = z.uuid().parse((await context.params).id);
    return noStoreJson(await saveInventory(inventoryInputSchema.parse(await boundedJson(request)), id));
  }, true);
}
