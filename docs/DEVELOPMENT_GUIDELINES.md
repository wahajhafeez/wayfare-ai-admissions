# Wayfare — Development Guidelines

The authoritative rules are in `.claude/CLAUDE.md` (coding standards, security, testing, git) and
the skills in `.claude/skills/`. This file is the practical "how do I…" for humans and Claude.

## Prerequisites
- Node **22+** (`.nvmrc`), pnpm **12** (version pinned in `package.json`; never npm or yarn).
- Docker (for local Postgres + MinIO).

## First-time setup
Run every command from the repo root. (macOS zsh doesn't treat `#` as a comment when typed, so
command blocks in these docs contain no comments.)

```bash
cd ~/Documents/"wayfare ai admisions"
pnpm install
pnpm run setup
```

`pnpm run setup` (scripts/setup.mjs): copies `.env` files if missing (never overwrites), checks
Docker, runs `db:up` (Postgres+pgvector :5434, MinIO :9000, console :9001), waits for Postgres,
builds `shared`, applies migrations. Safe to re-run.

`pnpm run doctor` (scripts/doctor.mjs) checks Node/pnpm versions, dependencies, env files, the shared
build, Docker and its containers, the database connection (and whether something other than Docker
holds port 5434), migrations, MinIO, and whether the API and web app are up — each with the fix.

`pnpm run db:migrate` (backend/scripts/migrate.mjs) applies migrations and prints the real
reason when it can't (drizzle-kit's own `migrate` exits silently on connection errors).

Optional admin account (credentials via env, not args):

```bash
ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='a long passphrase' pnpm run admin:create
```

E2E tests (`pnpm run test:e2e`) run on PGlite in-process with an in-memory fake for
object storage — no Docker needed for tests.

`pnpm run db:up` also starts MinIO (Chainguard's `cgr.dev/chainguard/minio` build — MinIO's own
images were removed from Docker Hub in Sept 2026) and creates the private `wayfare-documents` bucket
(`scripts/create-bucket.mjs`, which only ever touches a localhost endpoint). MinIO console: http://localhost:9001 (wayfare / wayfare-dev-secret). The defaults in
`backend/.env.example` already point at it.

## Daily loop
One command per terminal tab: `pnpm run dev:api` (http://localhost:4000/api/v1/health),
`pnpm run dev:web` (http://localhost:3000), `pnpm run dev:worker` (background jobs: document analysis, cleanup), and
`pnpm run dev:shared` only while editing `shared/`.

AI reading (T4): `LLM_PROVIDER=gemini`, `LLM_MODEL`, `LLM_API_KEY` in `backend/.env`; `pnpm run llm:check` sends one tiny
request to confirm the key and model. Gemini's free tier may use what you send — **only synthetic SAMPLE documents**.
Before committing: `pnpm run typecheck && pnpm run lint && pnpm test` (+ `pnpm run test:e2e`).

## Workspaces
| Path | Package | Notes |
|---|---|---|
| `shared/` | `@wayfare/shared` | zod contracts; rebuild after changes |
| `backend/` | `@wayfare/backend` | NestJS ESM — relative imports need `.js` |
| `frontend/` | `@wayfare/frontend` | Next.js 16 — read `frontend/AGENTS.md` before coding |

Add a dependency to one workspace: `pnpm --filter @wayfare/backend add <pkg>` (exact version;
review it first, security rule 5.2). Each workspace declares the tools it runs (TypeScript, Vitest) at the
same exact version as the root; Vite and the coverage provider live in the root `package.json`.

## How to…

**Add a backend domain module** → skill `backend-development`. `pnpm exec nest g module modules/<name>`
(run inside `backend/`), add controller/service/repository, register in `app.module.ts`, add tests.

**Change the schema** → skill `database-design`. Edit `backend/src/database/schema/<domain>.ts`,
generate a migration, review the SQL, apply locally, update `docs/DATABASE_SCHEMA.md`.

**Add an endpoint** → shared schema first, then controller/service, e2e test, update `docs/API_DOCUMENTATION.md`.

**Add an AI agent** → skill `ai-agents`. Never call the LLM outside `backend/src/ai/`.

**Seed catalog data** → only with Source rows; only from verified research (PDF §20 research tasks).

## Git workflow
- Branch per ticket: `feat/T01-auth-rbac`. Conventional Commits.
- PR template (in description): What · Why · How tested · Screenshots · Migration notes · Checklist (`code-review` skill).
- Squash-merge to `main`. Never commit `.env` files or real student documents (use synthetic fixtures).

## Definition of done (per ticket)
- [ ] Schema/migration, API, UI, tests delivered (skill `ticket-workflow`)
- [ ] Product rules respected (no guarantees/probabilities, sourced facts, data-driven attestation, narrow agents, in scope)
- [ ] typecheck, lint, unit, e2e green
- [ ] Docs updated: `IMPLEMENTATION_PROGRESS.md` (+ schema/API/architecture as affected)

## Test data & privacy
Use synthetic documents only (fake names, fake CNIC/passport numbers clearly marked SAMPLE).
Never put a real student's document in the repo, a fixture, an issue or a prompt.
