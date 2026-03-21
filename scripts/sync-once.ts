/**
 * Run one Esri → Neon sync from the terminal (no HTTP server).
 * Loads .env / .env.local the same way as `next dev` (via @next/env).
 *
 * Usage:
 *   pnpm sync:once              # default: full layer load
 *   pnpm sync:once incremental
 *   pnpm sync:once reconcile
 *   SYNC_MODE=full pnpm sync:once
 */

import { loadEnvConfig } from "@next/env";
import { desc, sql } from "drizzle-orm";

import { withDbConnection } from "@/lib/db";
import { syncRecords, syncRuns } from "@/lib/db/schema";
import { runSyncJob } from "@/lib/sync/run-sync";
import { isSyncMode, type SyncMode } from "@/lib/sync/types";

loadEnvConfig(process.cwd());

function resolveMode(): SyncMode {
  const fromArg = process.argv[2];
  if (fromArg && isSyncMode(fromArg)) {
    return fromArg;
  }

  const fromEnv = process.env.SYNC_MODE;
  if (fromEnv && isSyncMode(fromEnv)) {
    return fromEnv;
  }

  return "full";
}

async function main() {
  const mode = resolveMode();

  const summary = await runSyncJob(mode, "cli-manual");

  await withDbConnection(async (db) => {
    const [latest] = await db
      .select()
      .from(syncRuns)
      .orderBy(desc(syncRuns.startedAt))
      .limit(1);

    const [countRow] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(syncRecords);

    const serialize = (row: typeof latest) =>
      row
        ? {
            ...row,
            startedAt: row.startedAt?.toISOString() ?? null,
            finishedAt: row.finishedAt?.toISOString() ?? null,
            checkpointBefore: row.checkpointBefore?.toISOString() ?? null,
            checkpointAfter: row.checkpointAfter?.toISOString() ?? null,
          }
        : null;

    console.log(
      JSON.stringify(
        {
          mode,
          summary,
          latestSyncRun: serialize(latest),
          syncRecordsTotal: countRow?.total ?? null,
        },
        null,
        2,
      ),
    );
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
