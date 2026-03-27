-- Drop legacy identity / sync-tracking columns on `feature_layer` so the table
-- matches the fid-only upsert in `repository.ts`. Safe for DBs that still have
-- the old sync_records-style shape after a rename to `feature_layer`.

ALTER TABLE feature_layer
  DROP CONSTRAINT IF EXISTS sync_records_sync_key_sync_metadata_sync_key_fk;
ALTER TABLE feature_layer
  DROP CONSTRAINT IF EXISTS feature_layer_sync_key_sync_metadata_sync_key_fk;

DROP INDEX IF EXISTS feature_layer_sync_key_updated_idx;
DROP INDEX IF EXISTS sync_records_sync_key_updated_idx;
DROP INDEX IF EXISTS feature_layer_sync_key_deleted_idx;
DROP INDEX IF EXISTS sync_records_sync_key_deleted_idx;
DROP INDEX IF EXISTS feature_layer_sync_key_seen_run_idx;
DROP INDEX IF EXISTS sync_records_sync_key_seen_run_idx;

DO $$
DECLARE
  primary_key_name text;
BEGIN
  SELECT c.conname
  INTO primary_key_name
  FROM pg_constraint c
  JOIN pg_class t ON c.conrelid = t.oid
  JOIN pg_namespace n ON t.relnamespace = n.oid
  WHERE n.nspname = 'public'
    AND t.relname = 'feature_layer'
    AND c.contype = 'p';

  IF primary_key_name = 'sync_records_fid_pk' THEN
    ALTER TABLE public.feature_layer
      RENAME CONSTRAINT sync_records_fid_pk TO feature_layer_fid_pk;
  ELSIF primary_key_name IS NOT NULL
    AND primary_key_name <> 'feature_layer_fid_pk' THEN
    EXECUTE format(
      'ALTER TABLE public.feature_layer DROP CONSTRAINT %I',
      primary_key_name
    );
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'feature_layer'
      AND column_name = 'source_id'
  ) THEN
    UPDATE feature_layer
    SET
      fid = coalesce(
        nullif(trim(fid), ''),
        nullif(trim(objectid::text), ''),
        nullif(trim(source_id), '')
      )
    WHERE
      fid IS null
      OR trim(fid) = '';
  ELSE
    UPDATE feature_layer
    SET
      fid = coalesce(
        nullif(trim(fid), ''),
        nullif(trim(objectid::text), '')
      )
    WHERE
      fid IS null
      OR trim(fid) = '';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM feature_layer
    WHERE fid IS null
       OR trim(fid) = ''
  ) THEN
    RAISE EXCEPTION 'feature_layer: cannot finalize fid PK while some rows have empty fid (backfill objectid/source_id first).';
  END IF;

  IF EXISTS (
    SELECT fid
    FROM feature_layer
    GROUP BY fid
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'feature_layer: duplicate fid values; dedupe before migration.';
  END IF;
END $$;

ALTER TABLE feature_layer
  ALTER COLUMN fid SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'feature_layer'
      AND c.conname = 'feature_layer_fid_pk'
  ) THEN
    ALTER TABLE public.feature_layer
      ADD CONSTRAINT feature_layer_fid_pk PRIMARY KEY (fid);
  END IF;
END $$;

ALTER TABLE feature_layer
  DROP COLUMN IF EXISTS sync_key,
  DROP COLUMN IF EXISTS source_id,
  DROP COLUMN IF EXISTS source_updated_at,
  DROP COLUMN IF EXISTS geometry,
  DROP COLUMN IF EXISTS record_hash,
  DROP COLUMN IF EXISTS is_deleted,
  DROP COLUMN IF EXISTS deleted_at,
  DROP COLUMN IF EXISTS last_seen_at,
  DROP COLUMN IF EXISTS last_seen_run_id;
