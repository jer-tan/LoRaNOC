// Schema-generation companion for Better Auth's CLI. Keep schema-affecting options
// synchronized with auth.ts; this file intentionally omits Next's server-only guard
// because the official CLI cannot evaluate guarded modules.
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { neon } from "@neondatabase/serverless";
import { betterAuth } from "better-auth";
import { drizzle } from "drizzle-orm/neon-http";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");

const db = drizzle({ client: neon(databaseUrl) });

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg" }),
  emailAndPassword: { enabled: true },
  rateLimit: { storage: "database", modelName: "rateLimit" },
});
