-- Optional: least-privilege roles for production.
-- Run as the database owner (e.g. neondb_owner) after migrations.
--
-- 1. Create roles in the Neon console or:
--    CREATE ROLE cron_writer WITH LOGIN PASSWORD '...';
--    CREATE ROLE app_reader WITH LOGIN PASSWORD '...';
--
-- 2. Apply grants below. The sync worker uses `cron_writer`; consumer apps use `app_reader`.
--
-- Mirror trigger runs as SECURITY DEFINER (table owner), so `cron_writer` does not need
-- DML on `feature_layer`—only on `feature_layer_write` and sync tables.

GRANT USAGE ON SCHEMA public TO cron_writer, app_reader;

GRANT SELECT, INSERT, UPDATE, DELETE ON feature_layer_write TO cron_writer;
GRANT SELECT, INSERT, UPDATE, DELETE ON sync_metadata TO cron_writer;
GRANT SELECT, INSERT, UPDATE, DELETE ON sync_runs TO cron_writer;

-- Read model for apps and other services (joins, FKs target this table).
GRANT SELECT ON feature_layer TO app_reader;

-- Ensure app_reader cannot touch ingest or sync tables (safe if role had no grants yet).
REVOKE ALL ON feature_layer_write FROM app_reader;
REVOKE ALL ON sync_metadata FROM app_reader;
REVOKE ALL ON sync_runs FROM app_reader;
