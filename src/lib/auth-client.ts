"use client";

import { createAuthClient } from "better-auth/react";
import { adminClient } from "better-auth/client/plugins";

import { betterAuthRoles } from "@/lib/auth-access";

export const authClient = createAuthClient({
  plugins: [adminClient({ roles: betterAuthRoles })],
});

export const { signIn, signUp, signOut, useSession } = authClient;
