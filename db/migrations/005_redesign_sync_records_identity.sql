-- Redesign sync record identity around fid and remove run-based delete tracking.

alter table sync_runs
  drop column if exists records_soft_deleted;

drop index if exists sync_records_sync_key_updated_idx;
drop index if exists sync_records_sync_key_deleted_idx;
drop index if exists sync_records_sync_key_seen_run_idx;

alter table sync_records
  drop constraint if exists sync_records_sync_key_sync_metadata_sync_key_fk;

do $$
begin
  if exists (
    select 1
    from sync_records
    where fid is null or btrim(fid) = ''
  ) then
    raise exception 'Cannot promote sync_records.fid to primary key while null or empty fid values exist.';
  end if;

  if exists (
    select fid
    from sync_records
    group by fid
    having count(*) > 1
  ) then
    raise exception 'Cannot promote sync_records.fid to primary key while duplicate fid values exist.';
  end if;
end $$;

do $$
declare
  primary_key_name text;
begin
  select conname
  into primary_key_name
  from pg_constraint
  where conrelid = 'sync_records'::regclass
    and contype = 'p';

  if primary_key_name is not null then
    execute format(
      'alter table sync_records drop constraint %I',
      primary_key_name
    );
  end if;
end $$;

alter table sync_records
  alter column fid set not null;

alter table sync_records
  add constraint sync_records_fid_pk primary key (fid);

alter table sync_records
  drop column if exists sync_key,
  drop column if exists source_id,
  drop column if exists source_updated_at,
  drop column if exists geometry,
  drop column if exists record_hash,
  drop column if exists is_deleted,
  drop column if exists deleted_at,
  drop column if exists last_seen_at,
  drop column if exists last_seen_run_id;
