# Wayfare

**AI Admissions Operating System for Pakistani students applying to Europe.**
*"Your admissions journey, mapped."*

Wayfare turns a student's real documents and profile into verified, explainable European program
matches, a document-readiness checklist (including HEC / IBCC / MOFA attestation), and a
week-by-week roadmap. MVP destinations: Germany and Netherlands.

> Wayfare never guarantees admission, scholarships or visas, and never shows a "% chance".
> Every fact links to an official source with a verification date.

**Status (2026-12-13):** all ten MVP tickets (T1–T10) are built and tested (193 tests). Not done yet:
verified catalog/attestation data (empty on purpose), a real payment provider (checkout is test mode),
deployment. **New here? Start with [`.claude/docs/HANDOFF.md`](.claude/docs/HANDOFF.md).**

## Repository

| Path | What |
|---|---|
| `frontend/` | Next.js 16 web app (App Router, React 19, Tailwind v4) — [README](frontend/README.md), [Claude notes](frontend/.claude/CLAUDE.md) |
| `backend/` | NestJS 12 API (`/api/v1`) + background worker — [README](backend/README.md), [Claude notes](backend/.claude/CLAUDE.md) |
| `shared/` | `@wayfare/shared` — zod contracts used by both apps — [README](shared/README.md) |
| `docs/` | Product overview, architecture (ADRs), schema, API, guidelines, progress, Phase 2 backlog |
| `.claude/` | Claude instructions (`CLAUDE.md`), settings, skills, and `docs/` (handoff, feature map, gotchas, remaining work) |
| `scripts/` | `setup`, `doctor`, Docker check, bucket creation |

The three workspaces are not independent apps: `frontend` and `backend` both import `shared`, and the
frontend gets all data from the backend API. Install and run everything from this root folder.

## Quick start

Requirements: Node 22.22.3+ (`.nvmrc` = 22.23.5; `@nestjs/schematics` 12.0.12 refuses older 22.x), pnpm 12 (never npm or yarn), Docker Desktop (open and running). Run everything from
the repo root (the folder with this README), not from `backend/` or `frontend/`.

First time:

```bash
git guard scan                    # the copy must be clean before anything runs
pnpm install --frozen-lockfile
pnpm run setup
ADMIN_EMAIL=admin@example.com ADMIN_NAME="Admin" ADMIN_PASSWORD='…' pnpm run admin:create
# optional, for a walkthrough (API, worker and MinIO running): five TEST students + three TEST programs
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='…' pnpm run demo:seed
```

`setup` creates the `.env` files if missing, starts Postgres + MinIO, builds the shared contracts
and applies migrations. It stops at the first problem and says how to fix it.

Every day, in three terminal tabs:

```bash
pnpm run dev:api
```

```bash
pnpm run dev:web
```

```bash
pnpm run dev:worker
```

The worker runs background jobs (reading documents with AI, re-checking source pages every 6 hours,
cleanup). For AI reading, set `LLM_PROVIDER=gemini` and
`LLM_API_KEY` in `backend/.env` (free key: https://aistudio.google.com), then check it with `pnpm run llm:check`.
Without a key (`LLM_PROVIDER=fake`) everything works, but readings are placeholders.

Then open http://localhost:3000. API health: http://localhost:4000/api/v1/health

Something not working? Run this and fix what it reports, top to bottom:

```bash
pnpm run doctor
```

Checks before committing: `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run test:e2e`.

### Moving to another computer
Copy the folder without `node_modules`, `.next`, `dist`, `dist-worker`, `*.tsbuildinfo` and `.env*` files
(keep `.env.example`), then run the "First time" steps. Local database data doesn't travel with the code —
see `.claude/skills/local-setup/SKILL.md` for a `pg_dump` / restore if you need it.

## Security standards

This repo follows the SoftMind Developer Security Rules (v1.0) and is scanned by Git Guard on every commit,
merge, checkout and push.

- **pnpm only.** `pnpm install --frozen-lockfile`; never npm or yarn, never a `package-lock.json`. Every
  version in the `package.json` files is exact. Dependency build scripts are blocked; the reviewed ones are
  listed as `false` under `allowBuilds` in `pnpm-workspace.yaml`.
- **Before running code from a branch that is new to your machine:** `git guard scan`.
- **Before every commit:** `pnpm run typecheck && pnpm run lint && pnpm test`, then
  `pnpm run check:hidden-code` (no line over 200 characters in source or config, no text after a long run of
  spaces, no invisible Unicode).
- **Secrets** live only in `backend/.env` and `frontend/.env.local` (git-ignored). `.env.example` holds dummy
  values. The passwords in `docker-compose.yml` are for the local containers only.
- **Never commit** test results, coverage, database dumps or throwaway scripts. Put scratch work in
  `scratch/` or name it `*.scratch.*` (both git-ignored).
- **Not set up yet** (needed before the repo goes to GitHub): the CI workflow (secret scan, code scan,
  dependency audit, tests) and the pull-request template with the security checklist.

## Docs
- [Project overview](docs/PROJECT_OVERVIEW.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database schema](docs/DATABASE_SCHEMA.md)
- [API](docs/API_DOCUMENTATION.md)
- [Development guidelines](docs/DEVELOPMENT_GUIDELINES.md)
- [Implementation progress](docs/IMPLEMENTATION_PROGRESS.md)
- [Phase 2 backlog — what's left](docs/PHASE_2_BACKLOG.md)
- [Handoff](.claude/docs/HANDOFF.md) · [Feature map](.claude/docs/FEATURE_MAP.md) · [Gotchas](.claude/docs/GOTCHAS.md) · [Remaining work](.claude/docs/REMAINING_WORK.md)
