-- Prompt Studio — Add model_mode and resolved_model_id
-- Run this in the Supabase SQL Editor after 001_initial_schema.sql

-- ============================================================
-- 1. Add model_mode to prompt_versions
-- ============================================================

alter table public.prompt_versions
  add column model_mode text not null default 'manual'
  check (model_mode in ('auto_free', 'manual'));

-- ============================================================
-- 2. Add resolved_model_id to model_responses
-- ============================================================

alter table public.model_responses
  add column resolved_model_id text;
