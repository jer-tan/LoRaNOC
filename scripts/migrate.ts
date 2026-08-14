import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required to run migrations.");

  const db = drizzle({ client: neon(databaseUrl) });

  await migrate(db, { migrationsFolder: "drizzle" });
  console.info("Drizzle migrations applied successfully.");
}

void main();
