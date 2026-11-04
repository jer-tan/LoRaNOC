import { getResearch } from "@/lib/data/research";
import { OperationsError, operationsRoute } from "@/lib/operations-http";
import { buildResearchCsv, parseResearchQuery, ResearchError } from "@/lib/research";

export async function GET(request: Request) {
  return operationsRoute(request, async () => {
    try {
      const selection = parseResearchQuery(new URL(request.url).searchParams);
      const result = await getResearch(selection);
      return new Response(buildResearchCsv(result), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="fcri-research-${result.selection.since.slice(0, 10)}.csv"`,
          "Cache-Control": "private, no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (error) {
      if (error instanceof ResearchError) throw new OperationsError(error.status, error.code, error.message);
      throw error;
    }
  });
}
