import { eq, sql } from 'drizzle-orm';

import { type SyncDbSession } from '@/lib/db';
import { syncMetadata, syncRuns } from '@/lib/db/schema';

import type {
  NormalizedFeatureRecord,
  SyncCheckpoint,
  SyncMode,
  SyncRecordFlatFields,
  SyncRunContext,
} from './types';
import { SyncAlreadyRunningError } from './errors';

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

/** DB column names for `SyncRecordFlatFields`, in stable upsert order. */
const FLAT_SQL_COLUMNS: Record<keyof SyncRecordFlatFields, string> = {
  objectid: 'objectid',
  trlName: 'trl_name',
  parkName: 'park_name',
  trlId: 'trl_id',
  segId: 'seg_id',
  featureCode: 'feature_code',
  featCmnt: 'feat_cmnt',
  elevFt: 'elev_ft',
  cityJur: 'city_jur',
  zipCode: 'zip_code',
  supDist: 'sup_dist',
  xStreet: 'x_street',
  parking: 'parking',
  photo: 'photo',
  lat: 'lat',
  lon: 'lon',
  fid: 'fid',
  pointX: 'point_x',
  pointY: 'point_y',
  objectId2: 'object_id_2',
  globalId: 'global_id',
  creationDate: 'creation_date',
  creator: 'creator',
  editDate: 'edit_date',
  editor: 'editor',
  status: 'status',
};

const FLAT_FIELD_ORDER = Object.keys(FLAT_SQL_COLUMNS) as (keyof SyncRecordFlatFields)[];

const UPSERT_VALUE_COLUMNS = FLAT_FIELD_ORDER.length;

const FLAT_INSERT_COLUMNS = FLAT_FIELD_ORDER.map((k) => FLAT_SQL_COLUMNS[k]).join(',\n        ');

const FLAT_CONFLICT_SET = FLAT_FIELD_ORDER
  .filter((key) => key !== 'fid')
  .map(
  (k) => `${FLAT_SQL_COLUMNS[k]} = excluded.${FLAT_SQL_COLUMNS[k]}`,
  )
  .join(',\n        ');

function buildUpsertFeatureValues(record: NormalizedFeatureRecord): unknown[] {
  return FLAT_FIELD_ORDER.map((key) => record.flat[key]);
}

function buildUpsertFeatureBatchQuery(records: NormalizedFeatureRecord[]) {
  const values: unknown[] = [];
  const placeholders = records
    .map((record, index) => {
      const start = index * UPSERT_VALUE_COLUMNS;

      values.push(...buildUpsertFeatureValues(record));

      const indices = Array.from(
        { length: UPSERT_VALUE_COLUMNS },
        (_, columnIndex) => `$${start + columnIndex + 1}`,
      );

      return `(${indices.join(', ')})`;
    })
    .join(', ');

  return {
    text: `
      insert into feature_layer_write (
        ${FLAT_INSERT_COLUMNS}
      )
      values ${placeholders}
      on conflict (fid) do update
      set
        ${FLAT_CONFLICT_SET},
        updated_at = now()
      returning fid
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
      'select pg_try_advisory_lock($1, $2) as acquired',
      [LOCK_NAMESPACE, lockKey],
    );
    const lockRow = lockResult.rows[0];

    if (!lockRow?.acquired) {
      throw new SyncAlreadyRunningError(syncKey);
    }

    return await callback(db);
  } finally {
    try {
      await db.$client.query('select pg_advisory_unlock($1, $2)', [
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
      status: 'running',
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
  const result = await db.$client.query<{ fid: string }>(
    query.text,
    query.values,
  );

  return result.rowCount ?? result.rows.length;
}

export async function finishSyncRunSuccess(
  db: SyncDbSession,
  context: SyncRunContext,
  summary: {
    durationMs: number;
    pagesFetched: number;
    recordsFetched: number;
    recordsUpserted: number;
    checkpointAfter: Date | null;
  },
) {
  await db.transaction(async (tx) => {
    if (context.mode === 'full') {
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
        status: 'success',
        finishedAt: sql`now()`,
        durationMs: summary.durationMs,
        checkpointAfter: summary.checkpointAfter,
        pagesFetched: summary.pagesFetched,
        recordsFetched: summary.recordsFetched,
        recordsUpserted: summary.recordsUpserted,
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
      status: 'failed',
      finishedAt: sql`now()`,
      errorText: errorMessage,
    })
    .where(eq(syncRuns.id, runId));
}
