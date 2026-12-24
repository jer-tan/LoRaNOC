import { getLatestDeviceReading } from "@/lib/data/device-readings";
import { resolveDeviceShareLink } from "@/lib/data/device-share-links";

export const dynamic = "force-dynamic";

const publicHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex",
};

function problem(status: number, code: string, title: string, detail: string) {
  return Response.json({ type: `/api/problems/${code}`, title, status, detail }, {
    status, headers: { ...publicHeaders, "Content-Type": "application/problem+json" },
  });
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const identity = await resolveDeviceShareLink((await params).token);
    if (!identity) return problem(404, "share-link-not-found", "Share Link Not Found", "Check that you have the current link.");
    return Response.json(await getLatestDeviceReading(identity, new Date()), { headers: publicHeaders });
  } catch {
    return problem(500, "shared-reading-failed", "Shared Reading Unavailable", "The latest reading could not be loaded. Try again later.");
  }
}
