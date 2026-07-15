-- Prompt Studio — Atomic prompt + version creation via RPC
-- Run this in the Supabase SQL Editor after 002_model_mode.sql

-- The function runs inside a single PostgreSQL transaction.
-- auth.uid() is used for user_id — never passed from the client.
-- If the prompt_versions insert fails, the prompts insert is automatically rolled back.

create or replace function public.create_prompt_with_version(
  p_title         text,
  p_description   text,
  p_system_prompt text,
  p_user_prompt   text,
  p_variables     jsonb,
  p_selected_models jsonb,
  p_model_mode    text,
  p_temperature   numeric,
  p_max_tokens    integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_prompt_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  -- Insert prompt
  insert into public.prompts (user_id, title, description)
  values (v_user_id, p_title, p_description)
  returning id into v_prompt_id;

  -- Insert version (atomic — if this fails, prompt is rolled back)
  insert into public.prompt_versions (
    prompt_id, version_number, system_prompt, user_prompt,
    variables, selected_models, model_mode, temperature, max_tokens
  ) values (
    v_prompt_id, 1, p_system_prompt, p_user_prompt,
    p_variables, p_selected_models, p_model_mode, p_temperature, p_max_tokens
  );

  return v_prompt_id;
end;
$$;
