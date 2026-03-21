-- Allow sync_runs.mode = 'full' for nightly full-layer loads (app + DB constraint alignment).

alter table sync_runs drop constraint if exists sync_runs_mode_check;

alter table sync_runs
  add constraint sync_runs_mode_check
  check (mode in ('incremental', 'reconcile', 'full'));
