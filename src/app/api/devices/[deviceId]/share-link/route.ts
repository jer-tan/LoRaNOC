import { z } from "zod";

import { createDeviceShareLink, hasDeviceShareLink, revokeDeviceShareLink } from "@/lib/data/device-share-links";
import { getServerEnv } from "@/lib/env";
import { noStoreJson, operationsRoute, requireSameOrigin } from "@/lib/operations-http";
import type { DeviceIdentity } from "@/lib/operations-types";
import { parseOperationsQuery } from "@/lib/operations-validation";
import { deviceIdSchema } from "@/lib/ttn/validation";

export const dynamic = "force-dynamic";

const shareQuerySchema = z.object({ applicationId: z.string().trim().max(255) });

async function readIdentity(request: Request, params: Promise<{ deviceId: string }>): Promise<DeviceIdentity> {
  const deviceId = deviceIdSchema.parse((await params).deviceId);
  const { applicationId } = parseOperationsQuery(new URL(request.url).searchParams, shareQuerySchema);
  return { deviceId, applicationId: applicationId || null };
}

export function GET(request: Request, { params }: { params: Promise<{ deviceId: string }> }) {
  return operationsRoute(request, async ({ user }) => {
    const identity = await readIdentity(request, params);
    return noStoreJson({ active: await hasDeviceShareLink(user.id, identity) });
  });
}

export function POST(request: Request, { params }: { params: Promise<{ deviceId: string }> }) {
  return operationsRoute(request, async ({ user }) => {
    requireSameOrigin(request);
    const identity = await readIdentity(request, params);
    const origin = new URL(getServerEnv().BETTER_AUTH_URL).origin;
    const token = await createDeviceShareLink(user.id, identity);
    const url = `${origin}/api/shared/devices/${token}`;
    return noStoreJson({ active: true, url }, { status: 201, headers: { Location: url } });
  });
}

export function DELETE(request: Request, { params }: { params: Promise<{ deviceId: string }> }) {
  return operationsRoute(request, async ({ user }) => {
    requireSameOrigin(request);
    const identity = await readIdentity(request, params);
    await revokeDeviceShareLink(user.id, identity);
    return noStoreJson({ active: false });
  });
}
