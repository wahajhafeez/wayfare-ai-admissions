---
name: local-setup
description: Set up, run and troubleshoot Wayfare on a new or existing machine — prerequisites, pnpm run setup, the three dev processes, env files, Docker services, ports, migrations, admin account, Gemini key check, and the doctor script. Use when moving the project to another system, when "the site isn't running", or when any local service fails.
---

# Local setup — Wayfare

## Prerequisites
- Node **22+** (`.nvmrc`), pnpm **12** (pinned in `package.json`; never npm or yarn), Docker Desktop **open and running**.
- macOS, Linux or Windows (WSL2 recommended on Windows; run commands in the WSL shell).
- Work from the **repo root** — it's a pnpm workspace (`shared`, `backend`, `frontend`).

## First time on a machine
```bash
pnpm install
pnpm run setup
```
`setup` (scripts/setup.mjs) does, and stops at the first failure with a hint:
1. copies `backend/.env.example → backend/.env` and `frontend/.env.example → frontend/.env.local` if missing (never overwrites);
2. checks Docker; 3. `pnpm run db:up` (Postgres 17 + pgvector on **5434**, MinIO on **9000/9001**, creates the private bucket);
4. builds `@wayfare/shared`; 5. applies migrations (`pnpm run db:migrate`).

Create an admin (credentials from env, never typed into chat or committed):
```bash
ADMIN_EMAIL=admin@example.com ADMIN_NAME="Admin" ADMIN_PASSWORD='choose-one' pnpm run admin:create
```
Students sign up normally at `/sign-up`.

## Every day (three terminals)
| Terminal | Command | Check |
|---|---|---|
| API | `pnpm run dev:api` | http://localhost:4000/api/v1/health and `/health/ready` |
| Worker | `pnpm run dev:worker` | logs "Worker started: …"; needed for document reading + re-verification |
| Web | `pnpm run dev:web` | http://localhost:3000 |

Edit `shared/src`? Run `pnpm run build:shared` (or `pnpm run dev:shared` in a fourth terminal).

## Env reference
`backend/.env` (see `.env.example` for comments): `PORT`, `DATABASE_URL`, `SESSION_TTL_DAYS`,
`AUTH_RATE_LIMIT_PER_MINUTE`, `TRUST_PROXY_HOPS`, `S3_*`, `LLM_PROVIDER` (`fake|gemini`), `LLM_MODEL`,
`LLM_API_KEY`, `MALWARE_SCANNER`, `PAYMENT_PROVIDER` (`dev`), `ASSESSMENT_PRICE_MINOR`, `ASSESSMENT_CURRENCY`.
`frontend/.env.local`: `API_URL`. Env is zod-validated at boot (`backend/src/config/env.ts`) — a bad
value fails fast with the variable name.

Gemini: put the key in `backend/.env` yourself (never paste it into chat), set `LLM_PROVIDER=gemini`,
then `pnpm run llm:check`. Free tier → SAMPLE documents only.

## Troubleshooting order
1. `pnpm run doctor` — fix the first red line, re-run.
2. Docker down → open Docker Desktop, `pnpm run db:up`.
3. Demo data for a walkthrough: `ADMIN_EMAIL=… ADMIN_PASSWORD='…' pnpm run demo:seed` (API + MinIO running, worker ideally too) creates five TEST
   student accounts (password `Wayfare-demo-2026`; three with full profile, sample PDFs, shortlist and roadmap) and three TEST programs.
   Refuses production and non-local APIs. Re-running only adds what is missing.
4. Port busy (3000/4000/5434/9000) → find the process (`lsof -i :4000`), stop it, or change `PORT`/`API_URL` together.
4. Schema errors (`relation … does not exist`) → `pnpm run db:migrate`.
5. Stale shared types → `pnpm run build:shared`.
6. Start over locally (destroys local data): `pnpm run db:down`, `docker volume rm` the `pgdata`/`miniodata`
   volumes, `pnpm run setup`. Ask the user before deleting volumes.
More symptoms: `.claude/docs/GOTCHAS.md`. If none match, ask for the exact error and file (skill `debugging`).

## Moving to another machine
- Copy the repo **without** `node_modules`, `.next`, `dist`, `dist-worker`, `*.tsbuildinfo`, `.env*`
  (except `.env.example`). Then follow "First time" above.
- Local database contents don't travel with the code. To keep entered admin data:
  `docker exec <postgres-container> pg_dump -U wayfare wayfare > wayfare.sql` on the old machine,
  `psql postgres://wayfare:wayfare@localhost:5434/wayfare < wayfare.sql` on the new one (after `db:up`, before `db:migrate`).
