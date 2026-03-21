create extension if not exists pgcrypto;

create table if not exists sync_metadata (
  sync_key text primary key,
  last_synced_at timestamptz,
  last_reconciled_at timestamptz,
  last_run_id uuid,
  updated_at timestamptz not null default now()
);

create table if not exists sync_runs (
  id uuid primary key default gen_random_uuid(),
  sync_key text not null references sync_metadata (sync_key),
  mode text not null check (mode in ('incremental', 'reconcile', 'full')),
  status text not null check (status in ('running', 'success', 'failed')),
  triggered_by text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer,
  checkpoint_before timestamptz,
  checkpoint_after timestamptz,
  pages_fetched integer not null default 0,
  records_fetched integer not null default 0,
  records_upserted integer not null default 0,
  records_soft_deleted integer not null default 0,
  error_text text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists sync_runs_sync_key_started_at_idx
  on sync_runs (sync_key, started_at desc);

create table if not exists sync_records (
  sync_key text not null references sync_metadata (sync_key),
  source_id text not null,
  source_updated_at timestamptz not null,
  attributes jsonb not null default '{}'::jsonb,
  geometry jsonb,
  record_hash text not null,
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  last_seen_at timestamptz not null default now(),
  last_seen_run_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (sync_key, source_id)
);

create index if not exists sync_records_sync_key_updated_idx
  on sync_records (sync_key, source_updated_at desc);

create index if not exists sync_records_sync_key_deleted_idx
  on sync_records (sync_key, is_deleted, deleted_at);

create index if not exists sync_records_sync_key_seen_run_idx
  on sync_records (sync_key, last_seen_run_id);
