import { z } from "zod";

import { getDeviceHistory } from "@/lib/data/device-history";
import { requireApiSession, unauthorizedResponse } from "@/lib/require-session";
import { deviceIdSchema } from "@/lib/ttn/validation";
import { OperationsError } from "@/lib/operations-error";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  applicationId: z.string().trim().max(255).optional(),
  since: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).optional(),
  until: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).optional(),
  beforeId: z.string().regex(/^[1-9]\d{0,18}$/).transform(BigInt)
    .refine((value) => value <= 9223372036854775807n).optional(),
}).strict().refine((value) => !value.since || !value.until || value.since <= value.until, {
  message: "Start must be before end",
});

export async function GET(request: Request, context: { params: Promise<{ deviceId: string }> }) {
  if (!(await requireApiSession(request))) return unauthorizedResponse();
  const device = deviceIdSchema.safeParse((await context.params).deviceId);
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!device.success || !query.success) {
    return Response.json({ error: "Invalid history filters" }, { status: 400 });
  }
  try {
    const history = await getDeviceHistory({ deviceId: device.data, ...query.data });
    return Response.json(history, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OperationsError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "Unable to load sensor history" }, { status: 500 });
  }
}
