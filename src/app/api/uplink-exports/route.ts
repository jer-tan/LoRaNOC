import { exportUplinks } from "@/lib/data/telemetry";
import { requireApiSession } from "@/lib/require-session";
import { uplinkExportQuerySchema } from "@/lib/ttn/validation";
import { MAX_UPLINK_EXPORT_ROWS } from "@/lib/uplink-export";
import { OperationsError } from "@/lib/operations-error";

export const dynamic = "force-dynamic";

function problem(request: Request, input: {
  status: number;
  type: string;
  title: string;
  detail: string;
}) {
  return Response.json({
    type: `/api/problems/${input.type}`,
    title: input.title,
    status: input.status,
    detail: input.detail,
    instance: new URL(request.url).pathname,
  }, {
    status: input.status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Content-Type": "application/problem+json",
    },
  });
}

export async function GET(request: Request) {
  if (!(await requireApiSession(request))) {
    return problem(request, {
      status: 401,
      type: "authentication-required",
      title: "Authentication Required",
      detail: "Sign in before exporting uplink data.",
    });
  }

  const parsed = uplinkExportQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return problem(request, {
      status: 400,
      type: "invalid-export-query",
      title: "Invalid Export Query",
      detail: `Choose either a duration of 1–2160 hours or a record count of 1–${MAX_UPLINK_EXPORT_ROWS}.`,
    });
  }

  const query = parsed.data;
  const durationMode = query.mode === "duration";
  const maxRows = durationMode ? MAX_UPLINK_EXPORT_ROWS : query.count;
  const since = durationMode
    ? new Date(Date.now() - query.durationHours * 60 * 60 * 1_000)
    : undefined;

  try {
    const result = await exportUplinks({
      deviceId: query.deviceId,
      applicationId: query.applicationId,
      search: query.search,
      since,
      maxRows,
      rejectOverflow: durationMode,
    });

    if (result.limitExceeded) {
      return problem(request, {
        status: 422,
        type: "export-too-large",
        title: "Export Too Large",
        detail: `This duration contains more than ${MAX_UPLINK_EXPORT_ROWS.toLocaleString("en")} uplinks. Choose a shorter duration or export by record count.`,
      });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    return new Response(JSON.stringify(result.items, null, 2), {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Disposition": `attachment; filename="loranoc-uplinks-${timestamp}.json"`,
        "Content-Type": "application/json; charset=utf-8",
        "X-Export-Record-Count": result.items.length.toString(),
      },
    });
  } catch (error) {
    if (error instanceof OperationsError) return problem(request, { status: error.status, type: error.code, title: "Device Selection Required", detail: error.message });
    return problem(request, {
      status: 500,
      type: "export-failed",
      title: "Export Failed",
      detail: "The uplink export could not be generated. Try again later.",
    });
  }
}
