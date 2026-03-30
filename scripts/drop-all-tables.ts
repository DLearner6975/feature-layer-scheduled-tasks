/**
 * Run one Esri → Neon sync from the terminal (no HTTP server).
 * Loads .env / .env.local the same way as `next dev` (via @next/env).
 *
 * Usage:
 *   pnpm db:drop-all-tables
 */

import { loadEnvConfig } from '@next/env';
import { sql } from 'drizzle-orm';

import { withDbConnection } from '@/lib/db';

loadEnvConfig(process.cwd());

async function main() {
  await withDbConnection(async (db) => {
    await db.execute(sql`DROP SCHEMA public CASCADE`);
    await db.execute(sql`CREATE SCHEMA public`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
