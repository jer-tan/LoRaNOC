import { getResearch } from "@/lib/data/research";
import { noStoreJson, OperationsError, operationsRoute } from "@/lib/operations-http";
import { parseResearchQuery, ResearchError } from "@/lib/research";

export async function GET(request: Request) {
  return operationsRoute(request, async () => {
    try {
      const selection = parseResearchQuery(new URL(request.url).searchParams);
      return noStoreJson(await getResearch(selection));
    } catch (error) {
      if (error instanceof ResearchError) throw new OperationsError(error.status, error.code, error.message);
      throw error;
    }
  });
}
