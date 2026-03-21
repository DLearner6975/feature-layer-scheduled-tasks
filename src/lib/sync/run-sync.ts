import { withDbConnection } from "@/lib/db";
import { getSyncConfig } from "@/lib/env";
import { logError, logInfo } from "@/lib/logger";

import { finishSyncRunFailure, finishSyncRunSuccess, softDeleteMissingRecords, startSyncRun, upsertFeatureBatch, withSyncLock } from "./repository";
import { fetchFeatureBatches } from "./source-client";
import { normalizeFeatureRecord } from "./transform";
import type { SyncMode, SyncRunSummary } from "./types";

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Unknown sync failure.";
}

function withOverlap(checkpoint: Date | null, overlapSeconds: number): Date | null {
  if (!checkpoint) {
    return null;
  }

  return new Date(checkpoint.getTime() - overlapSeconds * 1000);
}

export async function runSyncJob(
  mode: SyncMode,
  triggeredBy: string,
): Promise<SyncRunSummary> {
  const config = getSyncConfig();

  return withDbConnection((db) =>
    withSyncLock(db, config.syncKey, async (lockedDb) => {
      const context = await startSyncRun(
        lockedDb,
        config.syncKey,
        mode,
        triggeredBy,
      );
      const startedAt = Date.now();
      const stats = {
        pagesFetched: 0,
        recordsFetched: 0,
        recordsUpserted: 0,
        recordsSoftDeleted: 0,
      };
      let checkpointAfter = context.checkpoint.lastSyncedAt;

      logInfo("sync.started", {
        runId: context.runId,
        syncKey: context.syncKey,
        mode,
        triggeredBy,
        checkpointBefore: context.checkpoint.lastSyncedAt?.toISOString() ?? null,
      });

      try {
        const checkpointForFetch =
          mode === "incremental"
            ? withOverlap(
                context.checkpoint.lastSyncedAt,
                config.syncOverlapSeconds,
              )
            : null;

        for await (const features of fetchFeatureBatches(
          config,
          mode,
          checkpointForFetch,
        )) {
          stats.pagesFetched += 1;
          stats.recordsFetched += features.length;

          const seenAt = new Date();
          const normalizedBatch = features.map((feature) =>
            normalizeFeatureRecord(feature, config, context.runId, seenAt),
          );

          for (const record of normalizedBatch) {
            if (!checkpointAfter || record.sourceUpdatedAt > checkpointAfter) {
              checkpointAfter = record.sourceUpdatedAt;
            }

            if (record.isDeleted) {
              stats.recordsSoftDeleted += 1;
            }
          }

          stats.recordsUpserted += await upsertFeatureBatch(
            lockedDb,
            normalizedBatch,
          );

          logInfo("sync.batch.upserted", {
            runId: context.runId,
            mode,
            batchSize: normalizedBatch.length,
            pagesFetched: stats.pagesFetched,
            recordsFetched: stats.recordsFetched,
          });
        }

        if (mode === "reconcile") {
          stats.recordsSoftDeleted += await softDeleteMissingRecords(
            lockedDb,
            config.syncKey,
            context.runId,
            new Date(),
          );
        }

        const durationMs = Date.now() - startedAt;
        const finalCheckpoint =
          mode === "incremental" || mode === "full"
            ? checkpointAfter
            : context.checkpoint.lastSyncedAt;

        await finishSyncRunSuccess(lockedDb, context, {
          durationMs,
          pagesFetched: stats.pagesFetched,
          recordsFetched: stats.recordsFetched,
          recordsUpserted: stats.recordsUpserted,
          recordsSoftDeleted: stats.recordsSoftDeleted,
          checkpointAfter: finalCheckpoint,
        });

        const summary: SyncRunSummary = {
          runId: context.runId,
          mode,
          status: "success",
          checkpointBefore: context.checkpoint.lastSyncedAt?.toISOString() ?? null,
          checkpointAfter: finalCheckpoint?.toISOString() ?? null,
          durationMs,
          pagesFetched: stats.pagesFetched,
          recordsFetched: stats.recordsFetched,
          recordsUpserted: stats.recordsUpserted,
          recordsSoftDeleted: stats.recordsSoftDeleted,
        };

        logInfo("sync.completed", summary);

        return summary;
      } catch (error) {
        const message = getErrorMessage(error);
        await finishSyncRunFailure(lockedDb, context.runId, message);

        logError("sync.failed", {
          runId: context.runId,
          syncKey: context.syncKey,
          mode,
          error: message,
        });

        throw error;
      }
    }),
  );
}
