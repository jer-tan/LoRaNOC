import "server-only";

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { apiKey } from "@better-auth/api-key";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";

import { db } from "@/db";
import * as authSchema from "@/db/auth-schema";
import { checkRoleChange, checkUserRemoval } from "@/lib/admin/users";
import { betterAuthRoles } from "@/lib/auth-access";
import { apiKeyOptions } from "@/lib/api-key-options";
import { getServerEnv } from "@/lib/env";
import { isAdminRole, platformRoles, type PlatformRole } from "@/lib/roles";

const env = getServerEnv();

export const auth = betterAuth({
  appName: "FCRI Urban Sensing Observatory",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: env.AUTH_ALLOW_SIGNUP !== "true",
    minPasswordLength: 12,
    maxPasswordLength: 128,
  },
  plugins: [admin({ roles: betterAuthRoles }), apiKey(apiKeyOptions)],
  databaseHooks: {
    user: {
      update: {
        async before(data, context) {
          if (!context || !["/admin/set-role", "/admin/update-user"].includes(context.path) || typeof data.role !== "string") return;
          if (!platformRoles.includes(data.role as PlatformRole)) {
            throw new Error("Account safety policy rejected an unknown role.");
          }

          const body = context.body as { userId?: unknown } | undefined;
          const actorId = context.context.session?.user.id;
          if (!actorId || typeof body?.userId !== "string") {
            throw new Error("Account safety policy could not validate the role change.");
          }

          const check = await checkRoleChange(actorId, body.userId, data.role as PlatformRole);
          if (!check.allowed) throw new Error(`Account safety policy: ${check.reason}`);
        },
      },
      delete: {
        async before(account, context) {
          if (!isAdminRole(account.role)) return;
          const actorId = context?.context.session?.user.id;
          if (!actorId) throw new Error("Account safety policy could not validate the deletion.");

          const check = await checkUserRemoval(actorId, account.id);
          if (!check.allowed) throw new Error(`Account safety policy: ${check.reason}`);
        },
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 3 },
    },
  },
  advanced: {
    useSecureCookies: env.BETTER_AUTH_URL.startsWith("https://"),
    disableOriginCheck: false,
    disableCSRFCheck: false,
  },
});

export type AuthSession = typeof auth.$Infer.Session;
