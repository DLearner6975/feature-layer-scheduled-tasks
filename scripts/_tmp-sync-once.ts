import { desc, sql } from "drizzle-orm";

import { withDbConnection } from "@/lib/db";
import { syncRecords, syncRuns } from "@/lib/db/schema";
import { runSyncJob } from "@/lib/sync/run-sync";

async function main() {
  const summary = await runSyncJob("incremental", "cli-manual");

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

    // eslint-disable-next-line no-console -- one-off CLI report
    console.log(
      JSON.stringify(
        {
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
