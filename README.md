# habitforge-web

Clean, minimalist **Next.js 16 + PostgreSQL 18** full-stack Habit & Focus Ledger with custom `scrypt` + HMAC `HttpOnly` session auth, strict user-scoped authorization, Playwright E2E tests, Docker Compose, and GitHub Actions CI.

## Features & Security
- **Session Auth:** `crypto.scrypt` salted password hashes (`timingSafeEqual`) + HMAC-SHA256 signed `HttpOnly` session cookies (`src/lib/auth.ts`).
- **Strict User Isolation:** Every habit query, check-in toggle, and delete checks `WHERE id = $1 AND user_id = $2`.
- **PostgreSQL Migrations:** Automatically ensures `users`, `habits`, and `habit_logs` tables exist (`migrations/001_init.sql`).
- **Health Probe:** `GET /api/health` checks `SELECT 1` (`200` up / `503` degraded).

## Quick Start (Docker Compose)

```powershell
cp .env.example .env
docker compose up --build
```

Open `http://127.0.0.1:3000`.

## Tests

```powershell
pnpm build         # Typecheck + production Next.js standalone build
pnpm run test:unit # Auth, HMAC tampering/expiry, streak & Zod unit tests
pnpm run test:int  # Real PostgreSQL registration, auth & cross-user isolation tests
pnpm run test:e2e  # Headless Chromium browser E2E (register -> create -> toggle -> reload -> relogin -> delete)
```
