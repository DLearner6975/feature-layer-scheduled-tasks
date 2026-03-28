/**
 * Prints which Postgres URL Drizzle uses (redacted) and public tables.
 * Run when Drizzle Studio does not show expected tables — usually wrong URL or empty DB.
 *
 * Usage: pnpm db:list-tables
 */

import { Pool, neonConfig } from "@neondatabase/serverless";
import ws from "ws";

import { loadDrizzleEnv } from "../load-drizzle-env";

loadDrizzleEnv();

if (typeof globalThis.WebSocket === "undefined") {
  neonConfig.webSocketConstructor = ws;
}

const usingMigrate = Boolean(process.env.DATABASE_URL_MIGRATE);
const url = process.env.DATABASE_URL_MIGRATE ?? process.env.DATABASE_URL;

function redactConnectionString(connectionString: string): string {
  try {
    const u = new URL(connectionString.replace(/^postgresql:/i, "http:"));
    return `postgresql://***@${u.host}${u.pathname}${u.search}`;
  } catch {
    return "(could not parse URL)";
  }
}

async function main() {
  if (!url) {
    console.error("Missing DATABASE_URL (and DATABASE_URL_MIGRATE is unset).");
    process.exitCode = 1;
    return;
  }

  console.log("Env resolution:");
  console.log(`  DATABASE_URL_MIGRATE set: ${usingMigrate}`);
  console.log(`  Effective URL (redacted): ${redactConnectionString(url)}`);

  const pool = new Pool({ connectionString: url, max: 1 });

  try {
    const { rows } = await pool.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables
       WHERE schemaname = 'public'
       ORDER BY tablename`,
    );

    console.log("\npublic tables:");
    if (rows.length === 0) {
      console.log("  (none — empty database or wrong schema)");
    } else {
      for (const r of rows) {
        console.log(`  - ${r.tablename}`);
      }
    }
  } finally {
    await pool.end();
  }
}

void main();
