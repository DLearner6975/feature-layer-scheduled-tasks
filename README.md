# Neon + Drizzle Sync Worker

This project includes a production-oriented synchronization pipeline for importing data from an external ArcGIS-style Feature Layer into Neon Postgres with Drizzle ORM/Kit, incremental updates, batch upserts, run logging, and hybrid delete handling.

## What It Does

- Uses `last_edited_date` to fetch only changed records after the last checkpoint
- Stores the checkpoint in `sync_metadata.last_synced_at`
- Performs batch upserts into `sync_records`
- Keeps reruns idempotent with `ON CONFLICT` upserts keyed by `(sync_key, source_id)`
- Applies hybrid delete handling:
  - honors upstream delete markers when available
  - runs periodic reconciliation that soft-deletes rows not seen in a full-source pass
- Logs every run in `sync_runs`
- Exposes protected App Router endpoints for manual or scheduled execution

## Database Setup

The app uses Drizzle schema definitions in `src/lib/db/schema.ts` and connects through Neon’s serverless driver.

For a brand-new Neon database, push the current schema:

```bash
pnpm db:push
```

For future schema changes, generate and apply Drizzle migrations:

```bash
pnpm db:generate
pnpm db:migrate
```

The original SQL baseline still lives in `db/migrations/001_sync_tables.sql` and should match the Drizzle schema.

## Environment

Copy the sample environment file and fill in the real values:

```bash
cp .env.example .env.local
```

Required variables:

- `DATABASE_URL`
- `CRON_SECRET`
- `SOURCE_FEATURE_LAYER_URL`

`DATABASE_URL` should point to your Neon database, typically using the pooled connection string with `sslmode=require`.

Useful optional variables:

- `SOURCE_SYNC_KEY`
- `SOURCE_API_TOKEN`
- `SOURCE_ARCGIS_USERNAME`
- `SOURCE_ARCGIS_PASSWORD`
- `SOURCE_ARCGIS_TOKEN_URL`
- `SOURCE_ARCGIS_REFERER`
- `SOURCE_ARCGIS_TOKEN_EXPIRATION_MINUTES`
- `SOURCE_ID_FIELD`
- `SOURCE_EDITED_AT_FIELD`
- `SOURCE_DELETED_FIELD`
- `SOURCE_DELETED_VALUES`
- `SOURCE_BASE_WHERE`
- `SOURCE_OUT_FIELDS`
- `SOURCE_RETURN_GEOMETRY`
- `SOURCE_PAGE_SIZE`
- `SOURCE_REQUEST_TIMEOUT_MS`
- `SYNC_OVERLAP_SECONDS`

ArcGIS auth supports two modes:

- Set `SOURCE_API_TOKEN` if you already have a valid ArcGIS token. The app appends it to layer queries as `token=...`.
- Or set `SOURCE_ARCGIS_USERNAME` and `SOURCE_ARCGIS_PASSWORD` to let the app request an ArcGIS token from `SOURCE_ARCGIS_TOKEN_URL` and append it to layer queries automatically. If both modes are configured, username/password auth takes precedence over `SOURCE_API_TOKEN`.

For hosted feature layers, point `SOURCE_FEATURE_LAYER_URL` at a specific layer when possible, for example `.../FeatureServer/0`. If you provide a `FeatureServer` root URL and it exposes exactly one layer, the app will automatically resolve that root to the single layer's query endpoint.

## Routes

Manual trigger:

```bash
curl -X POST http://localhost:3000/api/sync \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"mode":"incremental"}'
```

Manual reconciliation:

```bash
curl -X POST http://localhost:3000/api/sync \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"mode":"reconcile"}'
```

Direct scheduled routes:

- `GET /api/sync/incremental`
- `GET /api/sync/reconcile`

Both route styles require `Authorization: Bearer <CRON_SECRET>`.

## Scheduler

`vercel.json` schedules:

- `*/15 * * * *` for incremental sync runs
- `0 2 * * *` for daily reconciliation

On Vercel, define `CRON_SECRET` in the project environment. Vercel Cron automatically forwards it in the `Authorization` header as a bearer token.

## Local Development

Start the app:

```bash
pnpm dev
```

Trigger the routes manually while developing locally because Vercel Cron is not simulated by `next dev`.
