-- Prompt Studio — Initial Schema Migration
-- Run this in the Supabase SQL Editor

-- ============================================================
-- 1. profiles
-- ============================================================

create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can read their own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', null),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', null)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- 2. user_secrets
-- ============================================================

create table public.user_secrets (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  encrypted_value bytea not null,
  iv              bytea not null,
  auth_tag        bytea not null,
  secret_type     text not null default 'openrouter_api_key',
  key_hint        text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.user_secrets enable row level security;

-- No client-side SELECT policy — secrets are never readable from the browser
-- Only service_role can access this table

create policy "Users can insert their own secrets"
  on public.user_secrets for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own secrets"
  on public.user_secrets for update
  using (auth.uid() = user_id);

create policy "Users can delete their own secrets"
  on public.user_secrets for delete
  using (auth.uid() = user_id);

-- ============================================================
-- 3. prompts
-- ============================================================

create table public.prompts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.prompts enable row level security;

create policy "Users can read their own prompts"
  on public.prompts for select
  using (auth.uid() = user_id);

create policy "Users can create their own prompts"
  on public.prompts for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own prompts"
  on public.prompts for update
  using (auth.uid() = user_id);

create policy "Users can delete their own prompts"
  on public.prompts for delete
  using (auth.uid() = user_id);

-- ============================================================
-- 4. prompt_versions
-- ============================================================

create table public.prompt_versions (
  id               uuid primary key default gen_random_uuid(),
  prompt_id        uuid not null references public.prompts(id) on delete cascade,
  version_number   integer not null,
  system_prompt    text,
  user_prompt      text not null,
  variables        jsonb not null default '[]'::jsonb,
  selected_models  jsonb not null default '[]'::jsonb,
  temperature      numeric(3,2) not null default 0.7,
  max_tokens       integer not null default 4096,
  created_at       timestamptz not null default now(),

  constraint prompt_versions_prompt_id_version_number_key
    unique (prompt_id, version_number)
);

alter table public.prompt_versions enable row level security;

create policy "Users can read versions of their own prompts"
  on public.prompt_versions for select
  using (
    exists (
      select 1 from public.prompts
      where prompts.id = prompt_versions.prompt_id
        and prompts.user_id = auth.uid()
    )
  );

create policy "Users can insert versions for their own prompts"
  on public.prompt_versions for insert
  with check (
    exists (
      select 1 from public.prompts
      where prompts.id = prompt_versions.prompt_id
        and prompts.user_id = auth.uid()
    )
  );

-- ============================================================
-- 5. prompt_runs
-- ============================================================

create table public.prompt_runs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  prompt_id         uuid not null references public.prompts(id) on delete cascade,
  prompt_version_id uuid not null references public.prompt_versions(id) on delete cascade,
  variable_values   jsonb not null default '{}'::jsonb,
  status            text not null default 'running' check (status in ('running', 'completed', 'failed')),
  created_at        timestamptz not null default now()
);

alter table public.prompt_runs enable row level security;

create policy "Users can read their own runs"
  on public.prompt_runs for select
  using (auth.uid() = user_id);

create policy "Users can insert their own runs"
  on public.prompt_runs for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own runs"
  on public.prompt_runs for update
  using (auth.uid() = user_id);

-- ============================================================
-- 6. model_responses
-- ============================================================

create table public.model_responses (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references public.prompt_runs(id) on delete cascade,
  model_id      text not null,
  response_text text not null default '',
  tokens_input  integer not null default 0,
  tokens_output integer not null default 0,
  latency_ms    integer not null default 0,
  ttft_ms       integer not null default 0,
  cost_usd      numeric(10,6) not null default 0,
  status        text not null default 'streaming' check (status in ('streaming', 'completed', 'error')),
  error_message text,
  created_at    timestamptz not null default now()
);

alter table public.model_responses enable row level security;

create policy "Users can read responses for their own runs"
  on public.model_responses for select
  using (
    exists (
      select 1 from public.prompt_runs
      where prompt_runs.id = model_responses.run_id
        and prompt_runs.user_id = auth.uid()
    )
  );

create policy "Users can insert responses for their own runs"
  on public.model_responses for insert
  with check (
    exists (
      select 1 from public.prompt_runs
      where prompt_runs.id = model_responses.run_id
        and prompt_runs.user_id = auth.uid()
    )
  );

create policy "Users can update responses for their own runs"
  on public.model_responses for update
  using (
    exists (
      select 1 from public.prompt_runs
      where prompt_runs.id = model_responses.run_id
        and prompt_runs.user_id = auth.uid()
    )
  );

-- ============================================================
-- Indexes
-- ============================================================

create index idx_prompts_user_id        on public.prompts(user_id);
create index idx_prompt_versions_prompt_id on public.prompt_versions(prompt_id);
create index idx_prompt_runs_prompt_id  on public.prompt_runs(prompt_id);
create index idx_prompt_runs_user_id    on public.prompt_runs(user_id);
create index idx_model_responses_run_id on public.model_responses(run_id);
