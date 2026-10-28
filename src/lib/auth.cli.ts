// Schema-generation companion for Better Auth's CLI. Keep schema-affecting options
// synchronized with auth.ts; this file intentionally omits Next's server-only guard
// because the official CLI cannot evaluate guarded modules.
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { apiKey } from "@better-auth/api-key";
import { neon } from "@neondatabase/serverless";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/neon-http";

import { betterAuthRoles } from "./auth-access";
import { apiKeyOptions } from "./api-key-options";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");

const db = drizzle({ client: neon(databaseUrl) });

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  database: drizzleAdapter(db, { provider: "pg" }),
  emailAndPassword: { enabled: true },
  plugins: [admin({ roles: betterAuthRoles }), apiKey(apiKeyOptions)],
  rateLimit: { storage: "database", modelName: "rateLimit" },
});
