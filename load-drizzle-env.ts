import { loadEnvConfig } from "@next/env";

/**
 * Drizzle Kit loads `.env` before `drizzle.config.ts` runs, so `DATABASE_URL` may
 * already be set from `.env` only. Next's `loadEnvConfig` does not override keys
 * that exist in `process.env` (see @next/env `processEnv`). We clear the DB URL
 * keys first so `.env.development.local` → `.env.local` → `.env` match `next dev`.
 */
export function loadDrizzleEnv(): void {
  for (const key of ["DATABASE_URL", "DATABASE_URL_MIGRATE"] as const) {
    delete process.env[key];
  }

  loadEnvConfig(process.cwd(), true);
}
