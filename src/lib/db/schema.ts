import {
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import type { SyncMode, SyncRunStatus } from '@/lib/sync/types';

export const syncMetadata = pgTable('sync_metadata', {
  syncKey: text('sync_key').primaryKey(),
  lastSyncedAt: timestamp('last_synced_at', {
    withTimezone: true,
    mode: 'date',
  }),
  lastReconciledAt: timestamp('last_reconciled_at', {
    withTimezone: true,
    mode: 'date',
  }),
  lastRunId: uuid('last_run_id'),
  updatedAt: timestamp('updated_at', {
    withTimezone: true,
    mode: 'date',
  })
    .notNull()
    .defaultNow(),
});

export const syncRuns = pgTable(
  'sync_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    syncKey: text('sync_key')
      .notNull()
      .references(() => syncMetadata.syncKey),
    mode: text('mode').$type<SyncMode>().notNull(),
    status: text('status').$type<SyncRunStatus>().notNull(),
    triggeredBy: text('triggered_by').notNull(),
    startedAt: timestamp('started_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp('finished_at', {
      withTimezone: true,
      mode: 'date',
    }),
    durationMs: integer('duration_ms'),
    checkpointBefore: timestamp('checkpoint_before', {
      withTimezone: true,
      mode: 'date',
    }),
    checkpointAfter: timestamp('checkpoint_after', {
      withTimezone: true,
      mode: 'date',
    }),
    pagesFetched: integer('pages_fetched').notNull().default(0),
    recordsFetched: integer('records_fetched').notNull().default(0),
    recordsUpserted: integer('records_upserted').notNull().default(0),
    errorText: text('error_text'),
  },
  (table) => [
    index('sync_runs_sync_key_started_at_idx').on(
      table.syncKey,
      table.startedAt.desc(),
    ),
  ],
);

function featureLayerSharedColumns() {
  return {
    objectid: text('objectid'),
    trlName: text('trl_name'),
    parkName: text('park_name'),
    trlId: integer('trl_id'),
    segId: text('seg_id'),
    featureCode: text('feature_code'),
    featCmnt: text('feat_cmnt'),
    elevFt: text('elev_ft'),
    cityJur: text('city_jur'),
    zipCode: text('zip_code'),
    supDist: text('sup_dist'),
    xStreet: text('x_street'),
    parking: text('parking'),
    photo: text('photo'),
    lat: doublePrecision('lat'),
    lon: doublePrecision('lon'),
    fid: text('fid').primaryKey(),
    pointX: doublePrecision('point_x'),
    pointY: doublePrecision('point_y'),
    objectId2: integer('object_id_2'),
    globalId: text('global_id'),
    creationDate: timestamp('creation_date', {
      withTimezone: true,
      mode: 'date',
    }),
    creator: text('creator'),
    editDate: timestamp('edit_date', {
      withTimezone: true,
      mode: 'date',
    }),
    editor: text('editor'),
    status: text('status'),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
  };
}

/** Esri sync upserts — source of truth for ingestion (cron only). */
export const featureLayerWrite = pgTable(
  'feature_layer_write',
  featureLayerSharedColumns(),
);

/** Read mirror of `feature_layer_write` — app-facing SELECTs, joins, FKs. */
export const featureLayer = pgTable(
  'feature_layer',
  featureLayerSharedColumns(),
);
