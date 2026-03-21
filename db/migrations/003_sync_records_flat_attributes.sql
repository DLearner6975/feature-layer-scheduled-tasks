-- Replace JSONB `attributes` with typed columns for the Trailheads / trail feature layer.

alter table sync_records
  add column if not exists objectid text,
  add column if not exists trl_name text,
  add column if not exists park_name text,
  add column if not exists trl_id integer,
  add column if not exists seg_id text,
  add column if not exists feature_code text,
  add column if not exists feat_cmnt text,
  add column if not exists elev_ft text,
  add column if not exists city_jur text,
  add column if not exists zip_code text,
  add column if not exists sup_dist text,
  add column if not exists x_street text,
  add column if not exists parking text,
  add column if not exists photo text,
  add column if not exists lat double precision,
  add column if not exists lon double precision,
  add column if not exists fid text,
  add column if not exists point_x double precision,
  add column if not exists point_y double precision,
  add column if not exists object_id_2 integer,
  add column if not exists global_id text,
  add column if not exists creation_date timestamptz,
  add column if not exists creator text,
  add column if not exists edit_date timestamptz,
  add column if not exists editor text,
  add column if not exists status text;

-- Backfill from legacy JSON when present (no-op if `attributes` was already dropped).
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_name = 'sync_records' and column_name = 'attributes'
  ) then
    update sync_records set
      objectid = coalesce(objectid, attributes->>'OBJECTID'),
      trl_name = coalesce(trl_name, attributes->>'TRL_NAME'),
      park_name = coalesce(park_name, attributes->>'PARK_NAME'),
      trl_id = coalesce(
        trl_id,
        case
          when attributes->'TRL_ID' is null then null
          when jsonb_typeof(attributes->'TRL_ID') = 'number'
            then (attributes->'TRL_ID')::text::integer
          when nullif(trim(attributes->>'TRL_ID'), '') is not null
            then (nullif(trim(attributes->>'TRL_ID'), ''))::integer
          else null
        end
      ),
      seg_id = coalesce(seg_id, attributes->>'SEG_ID'),
      feature_code = coalesce(feature_code, attributes->>'FEATURE'),
      feat_cmnt = coalesce(feat_cmnt, attributes->>'FEAT_CMNT'),
      elev_ft = coalesce(elev_ft, attributes->>'ELEV_FT'),
      city_jur = coalesce(city_jur, attributes->>'CITY_JUR'),
      zip_code = coalesce(zip_code, attributes->>'ZIP_CODE'),
      sup_dist = coalesce(sup_dist, attributes->>'SUP_DIST'),
      x_street = coalesce(x_street, attributes->>'X_STREET'),
      parking = coalesce(parking, attributes->>'PARKING'),
      photo = coalesce(photo, attributes->>'PHOTO'),
      lat = coalesce(
        lat,
        case
          when attributes->'LAT' is null then null
          when jsonb_typeof(attributes->'LAT') = 'number'
            then (attributes->'LAT')::text::double precision
          when nullif(trim(attributes->>'LAT'), '') is not null
            then (nullif(trim(attributes->>'LAT'), ''))::double precision
          else null
        end
      ),
      lon = coalesce(
        lon,
        case
          when attributes->'LON' is null then null
          when jsonb_typeof(attributes->'LON') = 'number'
            then (attributes->'LON')::text::double precision
          when nullif(trim(attributes->>'LON'), '') is not null
            then (nullif(trim(attributes->>'LON'), ''))::double precision
          else null
        end
      ),
      fid = coalesce(fid, attributes->>'FID'),
      point_x = coalesce(
        point_x,
        case
          when attributes->'x' is null then null
          when jsonb_typeof(attributes->'x') = 'number'
            then (attributes->'x')::text::double precision
          when nullif(trim(attributes->>'x'), '') is not null
            then (nullif(trim(attributes->>'x'), ''))::double precision
          else null
        end
      ),
      point_y = coalesce(
        point_y,
        case
          when attributes->'y' is null then null
          when jsonb_typeof(attributes->'y') = 'number'
            then (attributes->'y')::text::double precision
          when nullif(trim(attributes->>'y'), '') is not null
            then (nullif(trim(attributes->>'y'), ''))::double precision
          else null
        end
      ),
      object_id_2 = coalesce(
        object_id_2,
        case
          when attributes->'ObjectId2' is null then null
          when jsonb_typeof(attributes->'ObjectId2') = 'number'
            then (attributes->'ObjectId2')::text::integer
          when nullif(trim(attributes->>'ObjectId2'), '') is not null
            then (nullif(trim(attributes->>'ObjectId2'), ''))::integer
          else null
        end
      ),
      global_id = coalesce(global_id, attributes->>'GlobalID'),
      creation_date = coalesce(
        creation_date,
        case
          when attributes->'CreationDate' is null then null
          when jsonb_typeof(attributes->'CreationDate') = 'number'
            then to_timestamp(((attributes->'CreationDate')::text)::bigint / 1000.0)
          when nullif(trim(attributes->>'CreationDate'), '') is not null
            then nullif(trim(attributes->>'CreationDate'), '')::timestamptz
          else null
        end
      ),
      creator = coalesce(creator, attributes->>'Creator'),
      edit_date = coalesce(
        edit_date,
        case
          when attributes->'EditDate' is null then null
          when jsonb_typeof(attributes->'EditDate') = 'number'
            then to_timestamp(((attributes->'EditDate')::text)::bigint / 1000.0)
          when nullif(trim(attributes->>'EditDate'), '') is not null
            then nullif(trim(attributes->>'EditDate'), '')::timestamptz
          else null
        end
      ),
      editor = coalesce(editor, attributes->>'Editor'),
      status = coalesce(status, attributes->>'status');

    alter table sync_records drop column attributes;
  end if;
end $$;
