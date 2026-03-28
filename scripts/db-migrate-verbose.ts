/**
 * Applies Drizzle migrations with the same logic as `drizzle-kit migrate`, but
 * prints the underlying Postgres error on failure. drizzle-kit currently
 * calls `process.exit(1)` from its task UI without `console.error`, so failed
 * migrations often show only NOTICE lines and ELIFECYCLE.
 */

import { Pool, neonConfig } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { migrate } from 'drizzle-orm/neon-serverless/migrator';
import path from 'node:path';
import ws from 'ws';

import { getMigrationDatabaseUrl } from '@/lib/env';
import { loadDrizzleEnv } from '../load-drizzle-env';

loadDrizzleEnv();

if (typeof globalThis.WebSocket === 'undefined') {
  neonConfig.webSocketConstructor = ws;
}

const pool = new Pool({
  connectionString: getMigrationDatabaseUrl(),
  max: 1,
});

const db = drizzle({ client: pool });

async function main() {
  try {
    await migrate(db, {
      migrationsFolder: path.join(process.cwd(), 'db/migrations'),
    });
    console.log('Migrations applied successfully.');
  } catch (e) {
    console.error('Migration failed:');
    console.error(e);
    const msg = e instanceof Error ? e.message : String(e);
    if (
      /another process|in use|pooler|pgbouncer|too many connections|remaining connection slots/i.test(
        msg,
      )
    ) {
      console.error(
        '\nHint: Close Drizzle Studio and other DB clients. For Neon, try DATABASE_URL_MIGRATE with a direct (non-pooler) connection string from the dashboard, then rerun.',
      );
    }
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
