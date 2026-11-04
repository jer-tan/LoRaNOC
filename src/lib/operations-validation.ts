import { z } from "zod";
import { OperationsError } from "@/lib/operations-error";

export function parseOperationsQuery<S extends z.ZodRawShape>(params: URLSearchParams, schema: z.ZodObject<S>) {
  const allowed = new Set(Object.keys(schema.shape));
  const input: Record<string, string> = Object.create(null);
  for (const [key, value] of params) {
    if (!allowed.has(key) || Object.hasOwn(input, key)) throw new OperationsError(400, "invalid-parameters", "Supply each supported filter once.");
    input[key] = value;
  }
  return schema.parse(input);
}

export const inventoryInputSchema = z.object({
  applicationId: z.string().trim().max(255).default(""),
  deviceId: z.string().trim().min(1).max(255),
  displayName: z.string().trim().max(128).default(""),
  site: z.string().trim().max(128).default(""),
  owner: z.string().trim().max(128).default(""),
  notes: z.string().trim().max(2000).default(""),
  expectedIntervalSeconds: z.number().int().min(10).max(604800).default(60),
  allowedMissedIntervals: z.number().int().min(1).max(20).default(5),
  maintenance: z.boolean().default(false),
}).strict();

export const fleetQuerySchema = z.object({
  search: z.string().trim().max(255).default(""),
  site: z.string().trim().max(128).default(""),
  status: z.enum(["", "reporting", "overdue", "never_seen", "maintenance"]).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

export const alertQuerySchema = fleetQuerySchema.omit({ status: true }).extend({
  type: z.enum(["", "overdue", "sensor"]).default(""),
});

export type InventoryInput = z.infer<typeof inventoryInputSchema>;
export type FleetQuery = z.infer<typeof fleetQuerySchema>;
export type AlertQuery = z.infer<typeof alertQuerySchema>;
