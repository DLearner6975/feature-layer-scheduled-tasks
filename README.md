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
- `SOURCE_EDITED_AT_QUERY_FORMAT` (`timestamp` \| `epoch_ms`, default `timestamp`) — ArcGIS incremental filters: some layers need numeric epoch comparisons instead of `TIMESTAMP '...'` literals.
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

Manual reconciliation (full fetch + soft-delete rows missing from the source pass):

```bash
curl -X POST http://localhost:3000/api/sync \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"mode":"reconcile"}'
```

Nightly-style **full layer load** (same fetch as reconcile, but **no** soft-delete sweep; updates `last_synced_at` like incremental):

```bash
curl -X POST http://localhost:3000/api/sync \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"mode":"full"}'
```

Direct scheduled routes:

- `GET /api/sync/incremental`
- `GET /api/sync/full`
- `GET /api/sync/reconcile`

Both route styles require `Authorization: Bearer <CRON_SECRET>`.

## Scheduler

`vercel.json` schedules (all times are **UTC**, not your local timezone):

- `*/15 * * * *` → incremental sync
- `0 2 * * *` → **full** layer load (`/api/sync/full`)
- `0 3 * * 0` → weekly reconcile (`/api/sync/reconcile`, soft-delete pass)

On Vercel, define `CRON_SECRET` in the project environment. Vercel Cron automatically forwards it in the `Authorization` header as a bearer token.

### Large layers & timeouts

App Router sync routes use `maxDuration = 300` (5 minutes). If a run stops early with partial data:

- Lower `SOURCE_PAGE_SIZE` to shrink each Esri response.
- Split work with `SOURCE_BASE_WHERE` (e.g. regional batches) if the data model allows.
- Run the long job **off Vercel**: e.g. GitHub Actions on a schedule calling `GET https://your-app.vercel.app/api/sync/full` with `Authorization: Bearer $CRON_SECRET` — same Neon DB and sync code, but the workflow timeout can exceed Vercel’s limit.

## Troubleshooting

| Symptom | Things to check |
| --- | --- |
| No or few rows in Neon | `SOURCE_ID_FIELD` / `SOURCE_EDITED_AT_FIELD` match the layer (`…/FeatureServer/0?f=json` → `objectIdField`, fields). |
| Incremental returns nothing after first success | Expected if nothing changed since `sync_metadata.last_synced_at`. Try `full` or `reconcile`, or fix `SOURCE_EDITED_AT_QUERY_FORMAT` (`epoch_ms` vs `timestamp`). |
| Esri errors in logs | Auth/token, invalid `where` / `orderByFields`, or field types. |
| Run ends early | Vercel `maxDuration`; reduce page size or move the cron to a longer-running worker (see above). |

Verify health: query `sync_runs` for `status`, `records_fetched`, `records_upserted`, and compare `sync_records` counts to Esri `returnCountOnly` for the same `where` (with auth).

Apply `db/migrations/002_sync_runs_mode_full.sql` if your database was created from `001` only, so `sync_runs.mode` accepts `full`.

## Local Development

Start the app:

```bash
pnpm dev
```

Trigger the routes manually while developing locally because Vercel Cron is not simulated by `next dev`.

### Run a sync from the CLI (see data in Neon)

With `DATABASE_URL`, `CRON_SECRET`, `SOURCE_FEATURE_LAYER_URL`, and ArcGIS auth set in **`.env`** or **`.env.local`** (same as Next):

```bash
pnpm install
pnpm db:push   # once, if tables are not created yet
pnpm sync:once           # default: full layer → loads all features, updates last_synced_at
pnpm sync:once incremental
pnpm sync:once reconcile
```

The command prints JSON: `summary`, the latest `sync_runs` row, and **`syncRecordsTotal`** (row count in `sync_records`).

### Inspect rows in the database

- **Drizzle Studio** (GUI): `pnpm db:studio` — open `sync_records` and `sync_runs`.
- **SQL in Neon console**, for a quick sample:

```sql
select status, mode, records_fetched, records_upserted, error_text, started_at
from sync_runs
order by started_at desc
limit 5;

select count(*) from sync_records;

select source_id, source_updated_at, attributes->>'name' as name
from sync_records
limit 20;
```

If `sync_runs.status` is `failed`, read `error_text`. If `records_fetched` is `0`, check Esri env fields and auth (see **Troubleshooting**).
