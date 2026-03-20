---
name: Neon Drizzle Sync
overview: Adopt Neon Postgres with Neon’s serverless driver and make Drizzle ORM/Kit the primary database integration for the existing sync pipeline, while preserving the current route structure and sync behavior.
todos:
  - id: add-neon-drizzle-deps
    content: Add Neon serverless and Drizzle dependencies plus scripts/config for Drizzle Kit
    status: completed
  - id: define-drizzle-schema
    content: Create typed Drizzle schema for the existing sync tables and baseline migration flow
    status: completed
  - id: refactor-db-layer
    content: Replace the raw postgres client with a shared Drizzle database instance
    status: completed
  - id: migrate-sync-repository
    content: Rewrite repository and coordinator code to use Drizzle as the primary data layer while preserving sync behavior
    status: completed
  - id: update-docs-and-verify
    content: Update setup docs/env guidance and validate lint, tests, and route behavior
    status: completed
isProject: false
---

# Neon + Drizzle Sync Plan

## Goal

Convert the existing raw-`postgres` sync implementation to use Neon Postgres with Neon’s serverless driver plus Drizzle ORM/Kit as the primary database layer, without changing the public sync route behavior.

## Current Starting Point

- The sync routes already exist at `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/api/sync/route.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/api/sync/route.ts)` and `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/api/sync/[mode]/route.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/app/api/sync/[mode]/route.ts)`, and they already use Node runtime with `maxDuration`.
- Database access currently flows through `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db.ts)`, `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/run-sync.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/run-sync.ts)`, and `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/repository.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/repository.ts)`.
- Schema is currently managed as raw SQL in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/db/migrations/001_sync_tables.sql](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/db/migrations/001_sync_tables.sql)`.

## Target Shape

```mermaid
flowchart TD
  syncRoutes[SyncRoutes] --> runSync[RunSyncCoordinator]
  runSync --> drizzleDb[DrizzleDb]
  drizzleDb --> neonDriver[NeonServerlessDriver]
  drizzleDb --> schemaTables[DrizzleSchemaTables]
  schemaTables --> syncMetadata[SyncMetadata]
  schemaTables --> syncRuns[SyncRuns]
  schemaTables --> syncRecords[SyncRecords]
  runSync --> sourceClient[SourceClient]
```

## Planned Changes

- Add the Neon + Drizzle stack in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/package.json](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/package.json)`: `@neondatabase/serverless`, `drizzle-orm`, and `drizzle-kit`.
- Replace the current singleton `postgres` client in `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db.ts)` with a shared Drizzle database instance backed by Neon’s serverless driver.
- Introduce a typed Drizzle schema file, likely `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db/schema.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/db/schema.ts)`, covering `sync_metadata`, `sync_runs`, and `sync_records` from the existing SQL migration.
- Add `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/drizzle.config.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/drizzle.config.ts)` and package scripts for generate/migrate workflows.
- Rework `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/repository.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/repository.ts)` to use Drizzle tables and typed queries as the primary API. Keep Drizzle `sql` fragments only where needed for Postgres-specific operations like advisory locks or bulk conflict handling.
- Update `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/run-sync.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/src/lib/sync/run-sync.ts)` to consume the new Drizzle database object instead of the current `getSql()` client.
- Align `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/next.config.ts](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/next.config.ts)` with the new dependency set if the current `serverExternalPackages: ["postgres"]` setting is no longer needed.
- Update `[/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/README.md](/Users/d.yilla/Desktop/next-js-practices/chron-job-sample/README.md)` and the env example file to document Neon connection setup and Drizzle migration commands.

## Migration Strategy

- Keep the existing database shape as the source of truth for the first pass, then mirror it in Drizzle schema so the app behavior stays stable.
- Baseline Drizzle against the current tables instead of redesigning the schema mid-migration.
- Preserve the existing sync semantics: checkpoint advancement, idempotent upserts, reconciliation soft deletes, and advisory-lock-based overlap protection.

## Validation

- Verify TypeScript compatibility for the new Drizzle DB instance and repository functions.
- Run lint and tests after the refactor.
- Manually verify both sync entrypoints still produce the same success/failure response shape.
- Confirm the Drizzle schema matches the existing migration before generating new migrations.
