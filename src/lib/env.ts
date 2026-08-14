import "server-only";

import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().url().startsWith("postgresql://"),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
  TTN_WEBHOOK_SECRET: z.string().min(16),
  AUTH_ALLOW_SIGNUP: z.enum(["true", "false"]).default("false"),
});

let cachedEnv: z.infer<typeof serverEnvSchema> | undefined;

export function getServerEnv() {
  if (cachedEnv) return cachedEnv;

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid server environment configuration: ${names}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function isSignupAllowed() {
  return getServerEnv().AUTH_ALLOW_SIGNUP === "true";
}
