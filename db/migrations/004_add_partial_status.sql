-- Migration 004: Add 'partial' status to prompt_runs
-- The CHECK constraint must be dropped and recreated to add the new value.

alter table public.prompt_runs
  drop constraint if exists prompt_runs_status_check;

alter table public.prompt_runs
  add constraint prompt_runs_status_check
  check (status in ('running', 'completed', 'partial', 'failed'));
