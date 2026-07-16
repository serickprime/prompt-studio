# Prompt Studio

AI prompt testing and multi-model comparison studio. Write prompts, inject variables, and run them against multiple LLM models side-by-side — all from a single interface.

## Features

- **Prompt Editor** — system + user prompt with `{{variable}}` injection
- **Auto Free Mode** — shuffles free OpenRouter models automatically, no API cost
- **Manual Mode** — pick up to 4 models for side-by-side comparison
- **Streaming** — real-time SSE streaming with per-model panels
- **Metrics** — TTFT, latency, token counts, estimated cost
- **Fallback** — if a free model returns empty, automatically retries the next one
- **Encryption** — API keys stored AES-256-GCM, never exposed to the browser
- **Versioning** — every save creates a new version if content changed
- **History** — browse past runs with expandable model responses
- **Version Comparison** — word-level diff between any two versions
- **Restore** — restore a previous version as a new version (non-destructive)
- **Dark UI** — command-center aesthetic, zinc palette, indigo accent

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS 4 |
| UI | shadcn/ui, Lucide icons |
| Database | Supabase (PostgreSQL + RLS) |
| Auth | Supabase Auth (email/password) |
| LLM Gateway | OpenRouter (BYOK) |
| Validation | Zod v4 |
| Markdown | react-markdown + remark-gfm |

## Getting Started

### 1. Clone and install

```bash
git clone https://github.com/YOUR_USERNAME/prompt-studio.git
cd prompt-studio
npm install
```

### 2. Environment variables

Copy the example and fill in your values:

```bash
cp .env.local.example .env.local
```

Required variables:

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY
OPENROUTER_ENCRYPTION_KEY
```

Generate the encryption key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 3. Supabase setup

1. Create a project at [supabase.com](https://supabase.com)
2. Run the SQL migrations in order from `db/migrations/` in the SQL Editor
3. Copy the project URL and keys into `.env.local`

### 4. OpenRouter setup

1. Create an account at [openrouter.ai](https://openrouter.ai)
2. Generate an API key
3. Add it in the app under Settings after running the app

### 5. Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Available Scripts

```bash
npm run dev       # development server
npm run lint      # ESLint
npx tsc --noEmit  # TypeScript type check
npm run build     # production build
```

All three checks (lint, typecheck, build) must pass before committing.

## Project Structure

```
src/
  app/
    (auth)/         # login, signup
    (app)/          # dashboard, playground, settings
    api/            # /run, /models, streaming endpoints
  components/
    playground/     # model selector, response panels, editors, history, versions, diff
    prompts/        # prompt create/edit form
    ui/             # shadcn primitives
  lib/
    supabase/       # server, client, admin clients
    openrouter/     # models API with cache
    prompts/        # server actions, variable helpers
    validations/    # Zod schemas
    encryption.ts   # AES-256-GCM
db/
  migrations/       # SQL migrations (001–003)
```

## Status

MVP with full prompt lifecycle: create, edit, version, run, compare, restore. Includes Auto Free and Manual model selection, streaming, metrics, and run history. Single-user scope, no team features.

