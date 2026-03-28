# Neon + Drizzle Sync Worker

This project includes a production-oriented synchronization pipeline for importing data from an external ArcGIS-style Feature Layer into Neon Postgres with Drizzle ORM/Kit, full loads, batch upserts, run logging, and hybrid delete handling.

## What It Does

- Stores the latest full-load checkpoint in `sync_metadata.last_synced_at`
- Performs batch upserts into **`feature_layer_write`** (Esri ingest). A trigger keeps **`feature_layer`** in sync as the read model for apps, joins, and foreign keys.
- Keeps reruns idempotent with `ON CONFLICT` upserts keyed by `fid`
- Logs every run in `sync_runs`
- Exposes protected App Router endpoints for `full` and `reconcile` runs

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

The SQL migration history lives in `db/migrations/`. For schema changes over time, use `db:migrate` (or apply migrations in order) so your database reflects the latest Drizzle schema.

If **`pnpm db:migrate`** or **`pnpm db:migrate:verbose`** errors with something like **another process using** the DB, **pooler**, or **connection** issues:

1. **Close other clients** — Stop **Drizzle Studio**, Neon SQL tabs, and any app using that database so you are not at Neon’s **connection limit**.
2. **Use a direct Neon URL for migrations** — Pooled hostnames (`…-pooler…` / PgBouncer) can break or contend with DDL. In Neon, copy the **direct** (non-pooler) connection string into **`DATABASE_URL_MIGRATE`**, run `pnpm db:migrate:verbose`, then keep using the pooled URL in **`DATABASE_URL`** for the app at runtime.
3. **Wait and retry** — Transient pooler errors often clear after a few seconds.

### Write vs read tables

| Table | Purpose |
| --- | --- |
| **`feature_layer_write`** | Cron/sync upserts only (`ON CONFLICT` on `fid`). |
| **`feature_layer`** | Read mirror—use this for **`SELECT`**, joins, and FKs from other tables. Updated automatically after each write to **`feature_layer_write`**. |

Optional production hardening: create Postgres roles `cron_writer` and `app_reader`, then apply [`db/grants.sql`](db/grants.sql). Point runtime `DATABASE_URL` at `cron_writer`; use `app_reader` in consumer apps (never grant `app_reader` access to **`feature_layer_write`**).

## Environment

Copy the sample environment file and fill in the real values:

```bash
cp .env.example .env.local
```

Required variables:

- `DATABASE_URL`
- `CRON_SECRET`
- `SOURCE_FEATURE_LAYER_URL`

`DATABASE_URL` should point to your Neon database (for this worker, typically a **`cron_writer`**-style role in production), usually the pooled connection string with `sslmode=require`.

For **`pnpm db:generate`** / **`pnpm db:migrate`**, use the database **owner** URL, or set **`DATABASE_URL_MIGRATE`** to that URL so migrations keep working while runtime `DATABASE_URL` uses a restricted role.

Useful optional variables:

- `DATABASE_URL_MIGRATE` (owner connection for Drizzle migrations; falls back to `DATABASE_URL`)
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

Available HTTP routes:

- `GET /api/sync/full`
- `GET /api/sync/reconcile`

You can also call these endpoints with `POST` (same behavior) when manually triggering from scripts.

All route requests require `Authorization: Bearer <CRON_SECRET>`.

Manual examples:

```bash
curl -X POST http://localhost:3000/api/sync/full \
  -H "Authorization: Bearer $CRON_SECRET"
```

```bash
curl -X POST http://localhost:3000/api/sync/reconcile \
  -H "Authorization: Bearer $CRON_SECRET"
```

## Scheduler

`vercel.json` schedules (all times are **UTC**, not your local timezone):

- `0 2 * * 1-6` → **full** layer load Monday-Saturday (`/api/sync/full`)
- `0 1 * * 0` → weekly Sunday reconcile (`/api/sync/reconcile`, soft-delete pass)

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
| Full or reconcile returns no rows | Check `SOURCE_BASE_WHERE`, ArcGIS auth, and whether the source layer actually has matching data. |
| Esri errors in logs | Auth/token, invalid `where` / `orderByFields`, or field types. |
| Run ends early | Vercel `maxDuration`; reduce page size or move the cron to a longer-running worker (see above). |

Verify health: query `sync_runs` for `status`, `records_fetched`, `records_upserted`, and compare **`feature_layer`** (or **`feature_layer_write`**) row counts to Esri `returnCountOnly` for the same `where` (with auth)—both tables should match after a successful run.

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
pnpm sync:once reconcile
```

The command prints JSON: `summary`, the latest `sync_runs` row, and **`featureLayerTotal`** (row count in **`feature_layer`**, the read table).

### Inspect rows in the database

- **Drizzle Studio** (GUI): `pnpm db:studio` — open **`feature_layer`**, **`feature_layer_write`**, and `sync_runs`. The Drizzle config loads the same env files as Next (`.env`, `.env.local`, etc.) so `DATABASE_URL` matches `pnpm dev` and `pnpm db:migrate`. If you see **`EADDRINUSE` on port 4983**, another Studio (or process) is still running—quit that terminal or run `lsof -ti :4983 | xargs kill` (macOS/Linux), or use **`pnpm db:studio:alt`** to listen on port **4984** (open the URL Drizzle prints).
- **If Studio and `pnpm db:list-tables` disagree:** Drizzle Kit loads `.env` *before* `drizzle.config.ts`, and Next-style env merging does not override keys already in `process.env`. The repo uses [`load-drizzle-env.ts`](load-drizzle-env.ts) to clear `DATABASE_URL` / `DATABASE_URL_MIGRATE` and reload env so `.env.local` wins (same idea as `next dev`). Run `pnpm db:list-tables` after pulling latest — it should match Studio.
- **If tables are still wrong:** run `pnpm db:list-tables`. If you only see **`feature_layer`** (no **`feature_layer_write`**), migration `0002` has not run on that database — run `pnpm db:migrate:verbose`. If **`DATABASE_URL_MIGRATE`** is set, it overrides `DATABASE_URL` for Studio/migrate; point both at the same Neon branch or unset migrate URL when debugging.
- **SQL in Neon console**, for a quick sample:

```sql
select status, mode, records_fetched, records_upserted, error_text, started_at
from sync_runs
order by started_at desc
limit 5;

select count(*) from feature_layer;

select fid, trl_name, park_name
from feature_layer
limit 20;
```

If `sync_runs.status` is `failed`, read `error_text`. If `records_fetched` is `0`, check Esri env fields and auth (see **Troubleshooting**).
