import "server-only";

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import { getServerEnv } from "@/lib/env";

const client = neon(getServerEnv().DATABASE_URL);

export const db = drizzle({ client });
