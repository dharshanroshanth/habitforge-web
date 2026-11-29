# RFC-003: HabitForge — Full-Stack Habit & Focus Tracker (Next.js + PostgreSQL)

## Goal
Build a clean, editorial-minimalist **Stage 3** full-stack web application in Next.js (App Router, TypeScript) + PostgreSQL with real session authentication, strict user-scoped authorization, unit/DB integration tests, full-browser Playwright E2E tests, Docker Compose, and GitHub Actions CI.

## Core Architecture
- **Auth (`src/lib/auth.ts`):** Password hashing with `node:crypto` `scrypt` + random 16-byte salt (`timingSafeEqual` verification). Stateless HMAC-SHA256 signed `HttpOnly`, `SameSite=Lax` session cookie (`hf_session`).
- **Database (`migrations/001_init.sql`, `src/lib/db.ts`):**
  - `users (id BIGSERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TIMESTAMPTZ)`
  - `habits (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, title VARCHAR(120) NOT NULL, cadence VARCHAR(16) NOT NULL, target_minutes INT NOT NULL, created_at TIMESTAMPTZ)`
  - `habit_logs (habit_id BIGINT NOT NULL REFERENCES habits(id) ON DELETE CASCADE, log_date DATE NOT NULL, completed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (habit_id, log_date))`
- **Authorization & Failure Modes:**
  1. Every `/api/habits*` route requires a valid signed session cookie (`401` otherwise).
  2. Every mutation filters `WHERE id = $1 AND user_id = $2` so cross-user access returns `404` (never leaks or mutates another user's data).
  3. Tampered or expired session cookies fail signature verification and return `401`.
  4. Duplicate email registration returns `409 Conflict`; invalid input returns `400`.
  5. `/api/health` checks `SELECT 1` with a `2s` timeout (`503` if Postgres is down).
