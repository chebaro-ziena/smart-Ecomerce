# Smart Shop — AI-Powered E-Commerce

Next.js 16 (App Router, TypeScript) store where an admin uploads a product photo and Google
Gemini writes the product name, description, tags and category. Includes a public storefront,
checkout with a mock payment provider, an admin dashboard, email verification, background
jobs and Sentry error tracking.

## Stack

- Next.js 16 App Router + TypeScript + Tailwind CSS
- PostgreSQL + Prisma
- NextAuth (credentials login) with email verification
- Redis + BullMQ for background jobs, run by a separate worker process (`src/workers`)
- Upstash Redis REST API for rate limiting
- Google Gemini vision API for AI product generation (`src/lib/ai.ts`)
- Nodemailer over SMTP for email (Mailpit locally)
- Sentry (`@sentry/nextjs`) for error tracking
- Vitest for tests

## Architecture

```mermaid
flowchart LR
  Browser -->|HTTPS| Pages
  Browser -->|HTTPS| API
  Provider[Payment provider] -->|signed webhook| API
  Cron[External cron] -->|CRON_SECRET| API

  subgraph App[Next.js app]
    Pages[Pages - App Router] --> API[API routes]
    API --> Services[Services - src/lib]
  end

  Services -->|Prisma| PG[(PostgreSQL)]
  API -->|rate limits| Upstash[(Upstash REST)]
  Services -->|enqueue| Redis[(Redis / BullMQ)]

  Redis -->|consume| Workers
  Workers -.->|register schedules| Redis

  subgraph Workers[Worker process - pnpm worker]
    direction TB
    W1[email] ~~~ W2[payment] ~~~ W3[inventory] ~~~ W4[ai] ~~~ W5[maintenance]
  end

  Workers -->|read / write| PG
  Workers -->|send| SMTP[SMTP / Mailpit]
  Workers -->|vision| Gemini
```

The web app doesn't send email or call the AI model itself. It adds a job to Redis and
returns. The worker process runs the job, retries it if it fails, and is the only part
that talks to SMTP and Gemini. The worker also registers the scheduled jobs in Redis
when it starts.

## Setup

1. Copy the env file. Add `GEMINI_API_KEY` to enable AI generation. Everything else has
   working local defaults.
   ```
   cp .env.example .env
   ```

2. Start Postgres, Redis, the rate-limit proxy and Mailpit:
   ```
   docker compose up -d
   ```

3. Install dependencies, apply migrations, and seed an admin user and starter categories:
   ```
   pnpm install
   pnpm db:migrate:deploy
   pnpm seed
   ```

4. Run the web app and the worker in two terminals:
   ```
   pnpm dev
   pnpm worker:dev
   ```
   Visit `http://localhost:3000` for the storefront, `http://localhost:3000/login` to sign in
   as admin, and `http://localhost:8025` to see emails the app sends.

## How the AI flow works

1. Admin goes to **Admin Dashboard → + New product (AI)** and selects a photo.
2. The browser sends the image to `POST /api/admin/analyze`, which queues an `ai` job and
   returns a job ID right away.
3. The worker runs `analyze-product-image`, which sends the image to Gemini and asks for
   structured JSON (name, description, tags, category, suggested price).
4. The browser polls `GET /api/admin/analyze/:jobId` and fills the form with the result. The
   admin can edit anything before saving.
5. On save, `POST /api/admin/products` stores the image and creates the `Product` row
   (category is upserted by name).

If `GEMINI_API_KEY` isn't set, the job fails with a clear error and the admin can still fill
the form manually.

## Error tracking (Sentry)

Set `SENTRY_DSN` (server) and `NEXT_PUBLIC_SENTRY_DSN` (client) in `.env` to enable. Until then,
Sentry initialization is a no-op (`enabled: false`) so the app runs fine without it. All API routes
funnel errors through `src/lib/logger.ts` (`logError`), which logs to console and reports to Sentry
when configured.

## A note on this machine's npm

This machine's global `npm`/`npx` (via an nvm-windows install) is broken against the installed
Node 24 binary (`Class extends value undefined is not a constructor or null` — a stale bundled npm
incompatible with the node version). A working npm was fetched into `.binshim/npm-fresh` and a
wrapper script at `.binshim/npm` runs it with the correct `node.exe`. If `npm`/`npx` misbehave in a
fresh shell, call `./.binshim/npm <command>` directly, or fix the underlying nvm-windows install.

## Background jobs

Queues run on Redis + BullMQ in a separate worker process (`src/workers`), never inside Next.js requests.

| Command | Purpose |
|---|---|
| `docker compose up -d` | Postgres, Redis, rate-limit proxy, Mailpit (emails at http://localhost:8025) |
| `pnpm db:migrate:deploy` | Apply migrations |
| `pnpm dev` / `pnpm worker:dev` | Run the web app and workers (two terminals) |
| `docker compose --profile app up --build` | Full stack incl. migrate, app and worker containers |
| `pnpm test` / `pnpm test:integration` | Unit tests / Postgres tests (needs `TEST_DATABASE_URL`) |

Queues: `email`, `payment`, `inventory`, `ai`, `maintenance`. Recurring jobs (reconciliation, token cleanup, order expiry, reports) are registered by the worker on startup. Failed jobs are visible to admins at `/admin/jobs`.

Payments use the mock provider, which behaves like a real one: order and payment status change only through HMAC-signed webhooks (`/api/payments/webhook/mock`) or provider reconciliation, never from the browser.
