import postgres from "postgres";

import type { NormalizedFeatureRecord, SyncCheckpoint, SyncMode, SyncRunContext } from "./types";
import { SyncAlreadyRunningError } from "./errors";

const LOCK_NAMESPACE = 18_641;

type SqlClient = ReturnType<typeof postgres>;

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

async function ensureSyncMetadata(sql: SqlClient, syncKey: string) {
  await sql`
    insert into sync_metadata (sync_key)
    values (${syncKey})
    on conflict (sync_key) do nothing
  `;
}

export async function withSyncLock<T>(
  sql: SqlClient,
  syncKey: string,
  callback: (lockedSql: SqlClient) => Promise<T>,
): Promise<T> {
  const reserved = await sql.reserve();
  const lockKey = hashSyncKey(syncKey);

  try {
    const [lockRow] = await reserved`
      select pg_try_advisory_lock(${LOCK_NAMESPACE}, ${lockKey}) as acquired
    `;

    if (!lockRow?.acquired) {
      throw new SyncAlreadyRunningError(syncKey);
    }

    return await callback(reserved);
  } finally {
    try {
      await reserved`
        select pg_advisory_unlock(${LOCK_NAMESPACE}, ${lockKey})
      `;
    } finally {
      await reserved.release();
    }
  }
}

export async function startSyncRun(
  sql: SqlClient,
  syncKey: string,
  mode: SyncMode,
  triggeredBy: string,
): Promise<SyncRunContext> {
  await ensureSyncMetadata(sql, syncKey);

  const [metadata] = await sql`
    select last_synced_at, last_reconciled_at
    from sync_metadata
    where sync_key = ${syncKey}
  `;

  const checkpoint: SyncCheckpoint = {
    lastSyncedAt: toDateOrNull(metadata?.last_synced_at),
    lastReconciledAt: toDateOrNull(metadata?.last_reconciled_at),
  };

  const [run] = await sql`
    insert into sync_runs (
      sync_key,
      mode,
      status,
      triggered_by,
      checkpoint_before
    )
    values (
      ${syncKey},
      ${mode},
      'running',
      ${triggeredBy},
      ${checkpoint.lastSyncedAt}
    )
    returning id
  `;

  return {
    runId: String(run.id),
    syncKey,
    mode,
    checkpoint,
  };
}

export async function upsertFeatureBatch(
  sql: SqlClient,
  records: NormalizedFeatureRecord[],
): Promise<number> {
  if (records.length === 0) {
    return 0;
  }

  const rows = records.map((record) => ({
    sync_key: record.syncKey,
    source_id: record.sourceId,
    source_updated_at: record.sourceUpdatedAt,
    attributes: record.attributes,
    geometry: record.geometry,
    record_hash: record.recordHash,
    is_deleted: record.isDeleted,
    deleted_at: record.deletedAt,
    last_seen_at: record.lastSeenAt,
    last_seen_run_id: record.lastSeenRunId,
  }));

  const result = await sql`
    insert into sync_records ${sql(rows, [
      "sync_key",
      "source_id",
      "source_updated_at",
      "attributes",
      "geometry",
      "record_hash",
      "is_deleted",
      "deleted_at",
      "last_seen_at",
      "last_seen_run_id",
    ])}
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
  `;

  return result.count;
}

export async function softDeleteMissingRecords(
  sql: SqlClient,
  syncKey: string,
  runId: string,
  deletedAt: Date,
): Promise<number> {
  const result = await sql`
    update sync_records
    set
      is_deleted = true,
      deleted_at = coalesce(deleted_at, ${deletedAt}),
      updated_at = now()
    where
      sync_key = ${syncKey}
      and is_deleted = false
      and (last_seen_run_id is null or last_seen_run_id <> ${runId})
  `;

  return result.count;
}

export async function finishSyncRunSuccess(
  sql: SqlClient,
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
  await sql.begin(async (transaction) => {
    const tx = transaction as unknown as SqlClient;

    if (context.mode === "incremental") {
      await tx`
        update sync_metadata
        set
          last_synced_at = ${summary.checkpointAfter},
          last_run_id = ${context.runId},
          updated_at = now()
        where sync_key = ${context.syncKey}
      `;
    } else {
      await tx`
        update sync_metadata
        set
          last_reconciled_at = now(),
          last_run_id = ${context.runId},
          updated_at = now()
        where sync_key = ${context.syncKey}
      `;
    }

    await tx`
      update sync_runs
      set
        status = 'success',
        finished_at = now(),
        duration_ms = ${summary.durationMs},
        checkpoint_after = ${summary.checkpointAfter},
        pages_fetched = ${summary.pagesFetched},
        records_fetched = ${summary.recordsFetched},
        records_upserted = ${summary.recordsUpserted},
        records_soft_deleted = ${summary.recordsSoftDeleted}
      where id = ${context.runId}
    `;
  });
}

export async function finishSyncRunFailure(
  sql: SqlClient,
  runId: string,
  errorMessage: string,
) {
  await sql`
    update sync_runs
    set
      status = 'failed',
      finished_at = now(),
      error_text = ${errorMessage}
    where id = ${runId}
  `;
}
