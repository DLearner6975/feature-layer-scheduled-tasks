import { defineConfig } from 'drizzle-kit';

import { loadDrizzleEnv } from './load-drizzle-env';

loadDrizzleEnv();

// If set, this wins over DATABASE_URL — Studio/migrate/generate all use it. Point it at the same DB you expect in Studio.
const databaseUrl =
  process.env.DATABASE_URL_MIGRATE ?? process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    'Missing required environment variable: DATABASE_URL (or DATABASE_URL_MIGRATE for migrations)',
  );
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/lib/db/schema.ts',
  // out: './db/migrations',
  out: './db/drizzle',
  dbCredentials: {
    url: databaseUrl,
  },
  strict: true,
  verbose: true,
});
