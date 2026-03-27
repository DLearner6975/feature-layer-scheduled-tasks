/**
 * Applies Drizzle migrations with the same logic as `drizzle-kit migrate`, but
 * prints the underlying Postgres error on failure. drizzle-kit currently
 * calls `process.exit(1)` from its task UI without `console.error`, so failed
 * migrations often show only NOTICE lines and ELIFECYCLE.
 */

import { loadEnvConfig } from "@next/env";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import path from "node:path";
import ws from "ws";

import { getDatabaseUrl } from "@/lib/env";

loadEnvConfig(process.cwd());

if (typeof globalThis.WebSocket === "undefined") {
  neonConfig.webSocketConstructor = ws;
}

const pool = new Pool({
  connectionString: getDatabaseUrl(),
  max: 1,
});

const db = drizzle({ client: pool });

async function main() {
  try {
    await migrate(db, {
      migrationsFolder: path.join(process.cwd(), "db/migrations"),
    });
    console.log("Migrations applied successfully.");
  } catch (e) {
    console.error("Migration failed:");
    console.error(e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
