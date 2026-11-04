import { z } from "zod";

import { getDeviceReadings } from "@/lib/data/device-readings";
import { requireDeviceRead } from "@/lib/device-api-auth";
import { deviceIdSchema } from "@/lib/ttn/validation";
import { OperationsError } from "@/lib/operations-error";

export const dynamic = "force-dynamic";

const timestamp = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const querySchema = z.object({
  applicationId: z.string().trim().max(255).optional(),
  at: timestamp.optional(),
  since: timestamp.optional(),
  until: timestamp.optional(),
  beforeId: z.string().regex(/^[1-9]\d{0,18}$/).transform(BigInt)
    .refine((value) => value <= 9223372036854775807n).optional(),
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number)
    .refine((value) => value <= 100).default(50),
}).strict().refine((value) => !value.since || !value.until || value.since <= value.until);

function problem(request: Request, status: number, type: string, title: string, detail: string) {
  return Response.json({
    type: `/api/problems/${type}`,
    title,
    status,
    detail,
    instance: new URL(request.url).pathname,
  }, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0", "Content-Type": "application/problem+json" },
  });
}

export async function GET(request: Request, context: { params: Promise<{ deviceId: string }> }) {
  try {
    if (!(await requireDeviceRead(request))) {
      return problem(request, 401, "authentication-required", "Authentication Required", "Sign in or provide a valid device API key.");
    }

    const device = deviceIdSchema.safeParse((await context.params).deviceId);
    const params = new URL(request.url).searchParams;
    const query = querySchema.safeParse(Object.fromEntries(params));
    const now = new Date();
    if (!device.success || !query.success || new Set(params.keys()).size !== params.size || (query.data.at && query.data.at > now)) {
      return problem(request, 400, "invalid-device-readings-query", "Invalid Device Readings Query",
        "Use a valid device ID, unique supported parameters, timezone-aware timestamps with since no later than until and at no later than now, a positive 64-bit beforeId, and a limit of 1–100.");
    }

    const { at, ...filters } = query.data;
    const result = await getDeviceReadings({ deviceId: device.data, asOf: at ?? now, ...filters });
    if (!result) {
      return problem(request, 404, "device-not-found", "Device Not Found", "No uplinks are stored for this device ID.");
    }
    return Response.json(result, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    if (error instanceof OperationsError) return problem(request, error.status, error.code, "Device Selection Required", error.message);
    return problem(request, 500, "device-readings-failed", "Device Readings Unavailable", "The readings could not be loaded. Try again later.");
  }
}
