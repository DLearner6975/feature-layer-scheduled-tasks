-- Rename table to match application code (`feature_layer`). Safe to re-run.

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'sync_records'
  )
  and not exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'feature_layer'
  ) then
    alter table public.sync_records rename to feature_layer;
  end if;
end $$;

do $$
begin
  if exists (
    select 1
    from pg_constraint c
    join pg_class t on c.conrelid = t.oid
    join pg_namespace n on t.relnamespace = n.oid
    where n.nspname = 'public'
      and t.relname = 'feature_layer'
      and c.conname = 'sync_records_fid_pk'
  ) then
    alter table public.feature_layer
      rename constraint sync_records_fid_pk to feature_layer_fid_pk;
  end if;
end $$;
