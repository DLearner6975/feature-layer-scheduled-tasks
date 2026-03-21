import { and, eq, isNull, ne, or, sql } from "drizzle-orm";

import { type SyncDbSession } from "@/lib/db";
import { syncMetadata, syncRecords, syncRuns } from "@/lib/db/schema";

import type {
  NormalizedFeatureRecord,
  SyncCheckpoint,
  SyncMode,
  SyncRunContext,
} from "./types";
import { SyncAlreadyRunningError } from "./errors";

const LOCK_NAMESPACE = 18_641;

function hashSyncKey(syncKey: string): number {
  let hash = 0x811c9dc5;

  for (let index = 0; index < syncKey.length; index += 1) {
    hash ^= syncKey.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return hash | 0;
}

function toDateOrNull(value: unknown): Date | null {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value;
  }

  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function buildUpsertFeatureBatchQuery(records: NormalizedFeatureRecord[]) {
  const values: unknown[] = [];
  const placeholders = records
    .map((record, index) => {
      const start = index * 10;

      values.push(
        record.syncKey,
        record.sourceId,
        record.sourceUpdatedAt,
        record.attributes,
        record.geometry,
        record.recordHash,
        record.isDeleted,
        record.deletedAt,
        record.lastSeenAt,
        record.lastSeenRunId,
      );

      return `($${start + 1}, $${start + 2}, $${start + 3}, $${start + 4}, $${start + 5}, $${start + 6}, $${start + 7}, $${start + 8}, $${start + 9}, $${start + 10})`;
    })
    .join(", ");

  return {
    text: `
      insert into sync_records (
        sync_key,
        source_id,
        source_updated_at,
        attributes,
        geometry,
        record_hash,
        is_deleted,
        deleted_at,
        last_seen_at,
        last_seen_run_id
      )
      values ${placeholders}
      on conflict (sync_key, source_id) do update
      set
        source_updated_at = excluded.source_updated_at,
        attributes = excluded.attributes,
        geometry = excluded.geometry,
        record_hash = excluded.record_hash,
        is_deleted = excluded.is_deleted,
        deleted_at = excluded.deleted_at,
        last_seen_at = excluded.last_seen_at,
        last_seen_run_id = excluded.last_seen_run_id,
        updated_at = now()
      where
        sync_records.source_updated_at <= excluded.source_updated_at
        or sync_records.record_hash is distinct from excluded.record_hash
        or sync_records.is_deleted is distinct from excluded.is_deleted
      returning source_id
    `,
    values,
  };
}

async function ensureSyncMetadata(db: SyncDbSession, syncKey: string) {
  await db
    .insert(syncMetadata)
    .values({
      syncKey,
    })
    .onConflictDoNothing();
}

export async function withSyncLock<T>(
  db: SyncDbSession,
  syncKey: string,
  callback: (lockedDb: SyncDbSession) => Promise<T>,
): Promise<T> {
  const lockKey = hashSyncKey(syncKey);

  try {
    const lockResult = await db.$client.query<{ acquired: boolean }>(
      "select pg_try_advisory_lock($1, $2) as acquired",
      [LOCK_NAMESPACE, lockKey],
    );
    const lockRow = lockResult.rows[0];

    if (!lockRow?.acquired) {
      throw new SyncAlreadyRunningError(syncKey);
    }

    return await callback(db);
  } finally {
    try {
      await db.$client.query("select pg_advisory_unlock($1, $2)", [
        LOCK_NAMESPACE,
        lockKey,
      ]);
    } catch {
      // Best effort unlock: the connection is released immediately after this.
    }
  }
}

export async function startSyncRun(
  db: SyncDbSession,
  syncKey: string,
  mode: SyncMode,
  triggeredBy: string,
): Promise<SyncRunContext> {
  await ensureSyncMetadata(db, syncKey);

  const [metadata] = await db
    .select({
      lastSyncedAt: syncMetadata.lastSyncedAt,
      lastReconciledAt: syncMetadata.lastReconciledAt,
    })
    .from(syncMetadata)
    .where(eq(syncMetadata.syncKey, syncKey))
    .limit(1);

  const checkpoint: SyncCheckpoint = {
    lastSyncedAt: toDateOrNull(metadata?.lastSyncedAt),
    lastReconciledAt: toDateOrNull(metadata?.lastReconciledAt),
  };

  const [run] = await db
    .insert(syncRuns)
    .values({
      syncKey,
      mode,
      status: "running",
      triggeredBy,
      checkpointBefore: checkpoint.lastSyncedAt,
    })
    .returning({
      id: syncRuns.id,
    });

  return {
    runId: run.id,
    syncKey,
    mode,
    checkpoint,
  };
}

export async function upsertFeatureBatch(
  db: SyncDbSession,
  records: NormalizedFeatureRecord[],
): Promise<number> {
  if (records.length === 0) {
    return 0;
  }

  const query = buildUpsertFeatureBatchQuery(records);
  const result = await db.$client.query<{ source_id: string }>(
    query.text,
    query.values,
  );

  return result.rowCount ?? result.rows.length;
}

export async function softDeleteMissingRecords(
  db: SyncDbSession,
  syncKey: string,
  runId: string,
  deletedAt: Date,
): Promise<number> {
  const result = await db
    .update(syncRecords)
    .set({
      isDeleted: true,
      deletedAt: sql`coalesce(${syncRecords.deletedAt}, ${deletedAt})`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(syncRecords.syncKey, syncKey),
        eq(syncRecords.isDeleted, false),
        or(isNull(syncRecords.lastSeenRunId), ne(syncRecords.lastSeenRunId, runId)),
      ),
    )
    .returning({
      sourceId: syncRecords.sourceId,
    });

  return result.length;
}

export async function finishSyncRunSuccess(
  db: SyncDbSession,
  context: SyncRunContext,
  summary: {
    durationMs: number;
    pagesFetched: number;
    recordsFetched: number;
    recordsUpserted: number;
    recordsSoftDeleted: number;
    checkpointAfter: Date | null;
  },
) {
  await db.transaction(async (tx) => {
    if (context.mode === "incremental" || context.mode === "full") {
      await tx
        .update(syncMetadata)
        .set({
          lastSyncedAt: summary.checkpointAfter,
          lastRunId: context.runId,
          updatedAt: sql`now()`,
        })
        .where(eq(syncMetadata.syncKey, context.syncKey));
    } else {
      await tx
        .update(syncMetadata)
        .set({
          lastReconciledAt: sql`now()`,
          lastRunId: context.runId,
          updatedAt: sql`now()`,
        })
        .where(eq(syncMetadata.syncKey, context.syncKey));
    }

    await tx
      .update(syncRuns)
      .set({
        status: "success",
        finishedAt: sql`now()`,
        durationMs: summary.durationMs,
        checkpointAfter: summary.checkpointAfter,
        pagesFetched: summary.pagesFetched,
        recordsFetched: summary.recordsFetched,
        recordsUpserted: summary.recordsUpserted,
        recordsSoftDeleted: summary.recordsSoftDeleted,
      })
      .where(eq(syncRuns.id, context.runId));
  });
}

export async function finishSyncRunFailure(
  db: SyncDbSession,
  runId: string,
  errorMessage: string,
) {
  await db
    .update(syncRuns)
    .set({
      status: "failed",
      finishedAt: sql`now()`,
      errorText: errorMessage,
    })
    .where(eq(syncRuns.id, runId));
}
