---
name: postgres sync design
overview: Design and implement a production-ready incremental sync pipeline for an external feature API into PostgreSQL using a protected Next.js route handler, checkpointed batch upserts, sync-run logging, and scheduler integration.
todos:
  - id: choose-db-layer
    content: Pick the PostgreSQL client and migration approach for batch upserts and advisory locking.
    status: completed
  - id: define-schema
    content: Create destination, checkpoint, and sync-run tables with indexes and delete semantics.
    status: completed
  - id: build-sync-core
    content: Implement source fetch, transform, batch upsert, checkpoint advancement, and logging in reusable server modules.
    status: completed
  - id: add-trigger-route
    content: Expose a protected Next.js route handler that invokes the sync coordinator with Node runtime settings.
    status: completed
  - id: wire-scheduler
    content: Configure Vercel Cron and document env vars, secrets, and operational behavior.
    status: completed
  - id: test-reliability
    content: Add tests for idempotency, incremental replay, failure recovery, and delete reconciliation.
    status: completed
isProject: false
---

# Production Sync Plan

## Assumptions

- Start with the App Router already present in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app)`.
- Use `Vercel Cron` as the first scheduler target, while keeping the trigger route generic enough for GitHub Actions later.
- Use `soft delete` in the destination table plus a periodic reconciliation mode for deletes that are not surfaced by the upstream incremental API.
- Keep the sync job in the Node runtime because the Next.js docs for route handlers support segment config like `runtime = 'nodejs'` and `maxDuration` for server-side work.

## Current Repo State

- The app is a fresh Next App Router project with no API routes yet: `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/page.tsx](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/page.tsx)`.
- There is no database client, ORM, migration setup, or logging layer in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/package.json](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/package.json)`.
- The Next config is empty, so any Node-package tuning or scheduler config must be added in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/next.config.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/next.config.ts)`.

## Target Architecture

```mermaid
flowchart TD
  scheduler[Scheduler] --> trigger[ProtectedRouteHandler]
  trigger --> coordinator[SyncCoordinator]
  coordinator --> checkpoint[SyncMetadataTable]
  coordinator --> source[ExternalFeatureAPI]
  coordinator --> staging[BatchTransformAndStage]
  staging --> upsert[PostgresBulkUpsert]
  upsert --> target[DestinationTable]
  coordinator --> deleteFlow[DeleteReconciliation]
  coordinator --> logs[SyncRunLogTable]
```

## Implementation Shape

- Add a protected trigger route at `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/api/sync/route.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/api/sync/route.ts)`. It should accept `POST`, verify a shared secret header, set `export const runtime = 'nodejs'`, and define a conservative `maxDuration` aligned to the deployment limit.
- Keep the route thin by delegating to a coordinator module such as `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/run-sync.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/run-sync.ts)`.
- Add a PostgreSQL access layer in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db.ts)` using a low-level driver first. Favor SQL for the hot path because batch upserts and conflict handling are easier to reason about than row-by-row ORM writes.
- Create source-specific fetch/normalize code in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/source-client.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/source-client.ts)` and `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/transform.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/transform.ts)`.
- Put SQL-heavy helpers in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/repository.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/repository.ts)` so batching, checkpoints, and logging stay testable outside the route.

## Database Design

- Create a destination table keyed by the stable upstream record id. Include business columns plus sync columns like `source_updated_at`, `last_seen_at`, `deleted_at`, `created_at`, and `updated_at`.
- Create a metadata table for checkpointing, for example `sync_metadata(sync_key primary key, last_synced_at timestamptz, last_run_id uuid, updated_at timestamptz)`. Use one row per upstream feed.
- Create a sync-run log table such as `sync_runs(id uuid primary key, sync_key text, status text, started_at timestamptz, finished_at timestamptz, duration_ms integer, records_fetched integer, records_upserted integer, records_soft_deleted integer, error_text text, checkpoint_before timestamptz, checkpoint_after timestamptz)`.
- Add indexes on destination `source_id`, `source_updated_at`, and `deleted_at`, plus a unique key on `sync_metadata.sync_key`.
- Store these as SQL migrations under a path like `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/db/migrations](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/db/migrations)`.

## Sync Algorithm

1. Start a sync run row with status `running` and capture `checkpoint_before` from `sync_metadata.last_synced_at`.
2. Query the external API for records where `last_edited_date > checkpoint_before`, using pagination and stable ordering by timestamp plus source id.
3. Transform each page into normalized records and write them in batches using a single `INSERT ... VALUES ... ON CONFLICT (...) DO UPDATE` statement per batch.
4. Update `last_seen_at` for every fetched row and preserve idempotency by making the conflict target the stable upstream id.
5. Advance the checkpoint only after the full run succeeds. Use the max source `last_edited_date` seen during the run, not the wall clock time.
6. Finish the sync run row with counts, duration, and status `success`; on failure, persist `error_text` and leave the checkpoint unchanged.

## Idempotency And Concurrency

- Make the upsert deterministic: same source id and same `source_updated_at` should always converge to the same row state.
- Guard against overlapping scheduler invocations by using a Postgres advisory lock or a transactionally updated lease row in `sync_metadata`.
- Keep checkpoint updates in the same transaction boundary as the successful completion record where practical, so partial failures cannot move the cursor forward.
- Add a small overlap window if the upstream timestamp precision is coarse, for example refetch `last_synced_at - 1 second`, while relying on upsert idempotency to prevent duplicates.

## Delete Handling

- Prefer soft deletes by setting `deleted_at` when the upstream explicitly signals deletion.
- If the upstream incremental feed does not expose deletes, add a second reconciliation mode that periodically scans active destination ids against the authoritative source slice and marks missing rows as soft deleted.
- Keep reconciliation separate from the fast incremental job so normal syncs remain small and predictable.

## Logging And Operations

- Log one structured record per run start, page fetch, batch write, and completion or failure.
- Persist durable run metrics in `sync_runs`; console logging alone is not enough for production support.
- Return a compact JSON response from the route with `runId`, status, checkpoint movement, and counters so scheduler logs remain useful.
- Add env vars in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/.env.example](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/.env.example)`: `DATABASE_URL`, `SYNC_TRIGGER_SECRET`, `SOURCE_API_URL`, and any source-specific auth settings.

## Scheduler Integration

- Add `Vercel Cron` config so it calls the protected sync route on a fixed cadence, likely every 5 to 15 minutes depending on source volume.
- Keep the route scheduler-agnostic by authenticating via a shared secret header; that makes switching to GitHub Actions trivial.
- If the full sync may exceed route execution limits, split work into smaller page-bounded runs or move the coordinator to an external worker while keeping the same checkpoint and logging schema.

## Validation And Testing

- Add unit tests for transform logic, checkpoint advancement rules, and SQL batch-shape generation.
- Add integration coverage for three cases: initial load, incremental rerun with unchanged data, and replay of the same batch after partial failure.
- Add one delete/reconciliation test proving that reruns do not resurrect soft-deleted rows unless the source sends them back.
- Add a dry-run mode to the coordinator for safe validation against staging data before enabling the scheduler.

## Files Most Likely To Be Added

- `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/api/sync/route.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/api/sync/route.ts)`
- `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db.ts)`
- `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/run-sync.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/run-sync.ts)`
- `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/source-client.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/source-client.ts)`
- `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/repository.ts](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/repository.ts)`
- `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/db/migrations/001_sync_tables.sql](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/db/migrations/001_sync_tables.sql)`
- `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/.env.example](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/.env.example)`
- `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/vercel.json](file:///Users/d.yilla/Desktop/next-js-practices/chron-job-sample/vercel.json)`
