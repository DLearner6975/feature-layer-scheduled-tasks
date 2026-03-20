import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import type { SyncMode, SyncRunStatus } from "@/lib/sync/types";

export const syncMetadata = pgTable("sync_metadata", {
  syncKey: text("sync_key").primaryKey(),
  lastSyncedAt: timestamp("last_synced_at", {
    withTimezone: true,
    mode: "date",
  }),
  lastReconciledAt: timestamp("last_reconciled_at", {
    withTimezone: true,
    mode: "date",
  }),
  lastRunId: uuid("last_run_id"),
  updatedAt: timestamp("updated_at", {
    withTimezone: true,
    mode: "date",
  })
    .notNull()
    .defaultNow(),
});

export const syncRuns = pgTable(
  "sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    syncKey: text("sync_key")
      .notNull()
      .references(() => syncMetadata.syncKey),
    mode: text("mode").$type<SyncMode>().notNull(),
    status: text("status").$type<SyncRunStatus>().notNull(),
    triggeredBy: text("triggered_by").notNull(),
    startedAt: timestamp("started_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", {
      withTimezone: true,
      mode: "date",
    }),
    durationMs: integer("duration_ms"),
    checkpointBefore: timestamp("checkpoint_before", {
      withTimezone: true,
      mode: "date",
    }),
    checkpointAfter: timestamp("checkpoint_after", {
      withTimezone: true,
      mode: "date",
    }),
    pagesFetched: integer("pages_fetched").notNull().default(0),
    recordsFetched: integer("records_fetched").notNull().default(0),
    recordsUpserted: integer("records_upserted").notNull().default(0),
    recordsSoftDeleted: integer("records_soft_deleted").notNull().default(0),
    errorText: text("error_text"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (table) => [
    index("sync_runs_sync_key_started_at_idx").on(
      table.syncKey,
      table.startedAt.desc(),
    ),
  ],
);

export const syncRecords = pgTable(
  "sync_records",
  {
    syncKey: text("sync_key")
      .notNull()
      .references(() => syncMetadata.syncKey),
    sourceId: text("source_id").notNull(),
    sourceUpdatedAt: timestamp("source_updated_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    attributes: jsonb("attributes")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    geometry: jsonb("geometry").$type<Record<string, unknown> | null>(),
    recordHash: text("record_hash").notNull(),
    isDeleted: boolean("is_deleted").notNull().default(false),
    deletedAt: timestamp("deleted_at", {
      withTimezone: true,
      mode: "date",
    }),
    lastSeenAt: timestamp("last_seen_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    lastSeenRunId: uuid("last_seen_run_id"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.syncKey, table.sourceId] }),
    index("sync_records_sync_key_updated_idx").on(
      table.syncKey,
      table.sourceUpdatedAt.desc(),
    ),
    index("sync_records_sync_key_deleted_idx").on(
      table.syncKey,
      table.isDeleted,
      table.deletedAt,
    ),
    index("sync_records_sync_key_seen_run_idx").on(
      table.syncKey,
      table.lastSeenRunId,
    ),
  ],
);
