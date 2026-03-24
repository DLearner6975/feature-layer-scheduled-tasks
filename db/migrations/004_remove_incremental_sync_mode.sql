-- Remove historical incremental runs and tighten the allowed sync modes.

delete from sync_runs
where mode = 'incremental';

alter table sync_runs drop constraint if exists sync_runs_mode_check;

alter table sync_runs
  add constraint sync_runs_mode_check
  check (mode in ('reconcile', 'full'));
