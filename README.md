# Prompt Studio

AI prompt testing and multi-model comparison studio. Write prompts with `{{variables}}`, run them against multiple LLM models side-by-side, and compare results in real time — all from a single interface.

**This project is complete as an MVP. No further feature additions are planned.**

## Features

- **Prompt Editor** — system + user prompt with `{{variable}}` injection
- **Auto Free Mode** — shuffles free OpenRouter models automatically; retries on 429, 5xx, timeout, and empty responses; no API cost
- **Manual Selection** — pick up to 4 models for side-by-side comparison (free or paid)
- **Real-time Streaming** — tokens appear in the UI as the model generates them, not after
- **Metrics** — TTFT, latency, token counts, estimated cost per model
- **Encryption** — API keys stored AES-256-GCM in Supabase, never exposed to the browser
- **Versioning** — every save creates a new version (skipped if nothing changed)
- **History** — browse past runs with expandable model responses
- **Version Comparison** — word-level diff between any two versions
- **Restore** — restore a previous version as a new version (non-destructive)
- **Dark UI** — command-center aesthetic, zinc palette, indigo accent
- **Responsive** — works on mobile (320px+) through desktop (1440px+)
- **Tests** — built-in tests for critical pure functions (variable handling, version comparison, status logic, bytea encoding)

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack) |
| Language | TypeScript (strict mode) |
| Styling | Tailwind CSS 4 |
| UI | shadcn/ui, Lucide icons |
| Database | Supabase (PostgreSQL + RLS) |
| Auth | Supabase Auth (email/password + Google OAuth) |
| LLM Gateway | OpenRouter (BYOK — bring your own key) |
| Validation | Zod v4 |
| Markdown | react-markdown + remark-gfm |
| Diff | `diff` (word-level) |
| Encryption | AES-256-GCM via Node.js `crypto` |

## Requirements

- Node.js 20+
- npm
- Supabase project (free tier works)
- OpenRouter account + API key

## Getting Started

### 1. Clone and install

```bash
git clone https://github.com/serickprime/prompt-studio.git
cd prompt-studio
npm install
```

### 2. Environment variables

```bash
cp .env.local.example .env.local
```

Required variables in `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
OPENROUTER_ENCRYPTION_KEY=your-generated-key
```

### 3. Generate the encryption key

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Paste the output into `OPENROUTER_ENCRYPTION_KEY` in `.env.local`.

### 4. Supabase setup

1. Create a project at [supabase.com](https://supabase.com)
2. Open the SQL Editor
3. Run each migration in order:
   - `db/migrations/001_initial_schema.sql`
   - `db/migrations/002_model_mode.sql`
   - `db/migrations/003_create_prompt_rpc.sql`
   - `db/migrations/004_add_partial_status.sql`
4. Copy the project URL and keys into `.env.local`

### 5. OpenRouter setup

1. Create an account at [openrouter.ai](https://openrouter.ai)
2. Generate an API key (usually starts with `sk-or-v1-`)
3. After running the app, go to Settings and add your key

### 6. Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Available Commands

```bash
npm run dev          # development server (Turbopack)
npm run build        # production build
npm run start        # start production server
npm run lint         # ESLint
npx tsc --noEmit     # TypeScript type check
node --experimental-strip-types --test __tests__/pure.test.ts  # run tests
```

All three checks (lint, typecheck, build) must pass before committing.

## How Auto Free Works

When Auto Free mode is selected:

1. The app fetches all available free models from OpenRouter
2. Models are shuffled randomly
3. The first model is tried
4. If the model returns HTTP 429, 5xx, times out, or returns empty text, the next free model is tried automatically
5. Up to 10 free models are attempted before failing
6. The resolved model ID (the one that actually responded) is saved to the database
7. The cost is always $0.00

## How Manual Selection Works

When Manual mode is selected:

1. You pick 1-4 models from the searchable model list (free or paid)
2. All selected models run in parallel
3. Each model streams its response independently
4. Results appear side-by-side for comparison
5. Paid models charge your OpenRouter balance per request

## History and Versions

**History** tab shows all past runs with:
- Timestamp, version number, mode, status
- Expandable model responses with copy button
- Pagination (20 runs per page, Load more)

**Versions** tab shows all saved versions with:
- Version number and timestamp
- View any version (read-only)
- Compare any two versions (word-level diff)
- Restore any version (creates a new version, non-destructive)

## MVP Limitations

This is a single-user MVP. The following are explicitly **not included**:

- Payment processing or billing
- Team/workspace features
- User roles and permissions
- Public prompt library or marketplace
- Comments or collaboration
- Analytics or dashboards
- AI prompt improvement or scoring
- Export/import functionality
- Custom integrations beyond OpenRouter

## Security Notes

- **API keys** are encrypted with AES-256-GCM before storage
- **Encryption key** is stored server-side only, never sent to the browser
- **RLS policies** ensure all database queries are scoped to the authenticated user
- **Error messages** are sanitized before returning to the client (no stack traces, no internal details)
- **Service role key** is only used in server modules marked `server-only`
- **`.env.local`** is excluded from git via `.gitignore`
- **No secrets** are logged, committed, or exposed to the browser

## Troubleshooting

| Problem | Solution |
|---|---|
| "Encryption key not configured" | Generate a key and add it to `.env.local`, then restart the server |
| "No free models available" | OpenRouter may be temporarily down or free models may be exhausted. Try again later |
| "Rate limited" | You've hit OpenRouter's rate limit. Wait a moment and try again |
| "Invalid API key" | Check your OpenRouter key in Settings. Keys start with `sk-or-v1-` |
| Blank response panel | The model may be slow. Wait up to 30 seconds. If nothing appears, try a different model |
| Horizontal scroll on mobile | The layout adapts at different breakpoints. Try rotating to landscape |
| Build fails | Run `npm install`, then `npm run lint` and `npx tsc --noEmit` to identify the issue |

## Project Structure

```
src/
  app/
    (auth)/           # login, signup, OAuth callback
    (app)/            # dashboard, settings, prompts/[id], prompts/new
    api/              # /run, /models, /runs/.../stream
  components/
    playground/       # editor, model selector, response panels, history, versions, diff
    prompts/          # prompt list, create form
    layout/           # sidebar, topbar
    ui/               # shadcn primitives (button, card, input, label)
  lib/
    supabase/         # server, client, admin clients
    openrouter/       # models API with 1-hour cache
    prompts/          # server actions (CRUD, versions, runs, restore)
    secrets/          # API key management (encrypt, save, remove, test)
    validations/      # Zod schemas
    encryption.ts     # AES-256-GCM encrypt/decrypt, bytea encoding
    utils.ts          # cn() helper
  proxy.ts            # auth middleware (route protection)
db/
  migrations/         # SQL migrations (001–004)
__tests__/
  pure.test.ts        # tests for critical pure functions
```

## Status

**MVP COMPLETE.** Full prompt lifecycle: create, edit, version, run, compare, restore. Includes Auto Free with retry, Manual model selection, real-time streaming, metrics, run history, and version diff. Single-user scope.

This project is finished as an MVP. Do not propose further phases or features.
