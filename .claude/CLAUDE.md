# Wayfare — Claude project instructions

> AI Admissions Operating System for Pakistani students applying to European universities.
> Tagline: *"Your admissions journey, mapped."*
>
> Source of truth for scope, data model and priorities: **Wayfare Product Strategy v1 (PDF)** in the
> claude.ai project knowledge, condensed in `docs/PROJECT_OVERVIEW.md`. If this file and the PDF
> disagree, the PDF wins — flag the conflict, don't resolve it silently.

---

## 0. Start here (handoff, 2026-12-13)

**New to this repo? Read `.claude/docs/HANDOFF.md` first** (status, how to run, decisions, what's left),
then the `CLAUDE.md` of the workspace you'll touch: `frontend/.claude/CLAUDE.md` or `backend/.claude/CLAUDE.md`.
Skill `project-onboarding` walks through it.

- **Built:** all "First 10 development tickets" T1–T10 (T10 payment = test mode only). 203 tests green (2026-12-15).
- **Not built / not done:** real verified data (catalog is empty on purpose), real payment provider (D4),
  deployment (D5/D9/D10), email (D6), paid LLM tier, live browser test of T5–T10.
- **What to do next:** `.claude/docs/REMAINING_WORK.md` (P0 first) → detail in `docs/PHASE_2_BACKLOG.md`.
- Map of every route/endpoint/table: `.claude/docs/FEATURE_MAP.md`. Known traps: `.claude/docs/GOTCHAS.md`.

## 1. Objectives

Turn a student's real documents and profile into:
1. **Verified, explainable** European program matches (MVP: Germany + Netherlands).
2. A **document-readiness checklist**, including the Pakistan attestation chain (HEC / IBCC / MOFA).
3. A **week-by-week roadmap** and task list.

Central hypothesis to test before building past MVP: *students will pay for a verified,
personalized plan rather than free generic search.* What kills the product: **one confidently
wrong statement** about a deadline or requirement. Trust beats feature velocity.

## 2. Non-negotiable product rules (enforce in every design, line of code and review)

1. **No guarantees, no probabilities.** Never output or design anything that guarantees admission,
   scholarships or visas. No "% chance" or score. Matching verdicts are only
   `meets | does_not_meet | uncertain` + a human-readable reason (`@wayfare/shared` → `MatchVerdict`).
2. **Every fact is sourced.** Every fact-bearing record (Requirement, Program, Scholarship,
   Deadline, AttestationStep) has a `source_id` → Source with `source_url`, `last_verified_at`,
   `next_verification_due`, `confidence`. Stale or conflicting facts are shown as such.
   **Conflicts are flagged ("Conflicting information found — flagged for verification"), never
   silently resolved.**
3. **Attestation is data, not code.** HEC/IBCC/MOFA/embassy steps live in rules tables evaluated
   by a rules engine. No `if (board === 'FBISE')` in application code.
4. **AI agents are narrow.** One job, typed input, structured (zod) output, a validation step,
   low-confidence → flagged for human review. No giant multi-purpose prompt.
5. **Stay in MVP scope** (PDF §14 and §20). If asked for something on the *do-not-build* list,
   remind the user before helping (see `docs/PROJECT_OVERVIEW.md` §Scope).

Facts in the PDF about HEC fees, processes and deadlines are a **snapshot** — treat them as
"needs verification", never hardcode them, never present them as current.

## 3. Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 16 (App Router, RSC) + React 19 + TypeScript + Tailwind CSS v4 — `frontend/` |
| Backend | NestJS 12 (ESM) — HTTP API **and** queue worker entrypoint — `backend/` |
| Contracts | `@wayfare/shared` — zod schemas + enums shared by both apps — `shared/` |
| DB | PostgreSQL 17 + pgvector (no separate vector DB for MVP) |
| ORM / migrations | Drizzle ORM + drizzle-kit (SQL migrations committed, `0000`–`0009`) |
| Jobs | pg-boss (Postgres-backed queue, `pgboss` schema; no Redis) + `worker.ts` (ADR-014) |
| Files | S3-compatible object storage, private bucket, SSE-KMS; MinIO locally |
| AI | One LLM provider behind an `LlmClient` port; narrow agents. Gemini for development (ADR-013) |
| Tests | Vitest everywhere (backend unit + e2e with supertest); Playwright later for web e2e |
| Lint/format | Backend: oxlint + prettier. Frontend: eslint (next config) |
| Tooling | pnpm **12** workspaces (`pnpm-workspace.yaml`), Node 22.22.3+ (`.nvmrc`). Never npm or yarn (company rule 5.0) |

Full rationale and open decisions: `docs/ARCHITECTURE.md`.

## 4. Architecture in one paragraph

Next.js is the **UI and a thin BFF**: server components and server actions call the NestJS API
with the user's session cookie forwarded; they hold **no business logic and no DB access**.
NestJS owns auth/RBAC, all domain logic, the rules engine, the AI agent layer, document storage
and the job queue. The same Nest codebase boots twice: `main.ts` (HTTP) and `worker.ts`
(pg-boss consumers for document analysis and scheduled re-verification). Postgres is the single
source of truth (relational + pgvector + queue).

## 5. Directory structure

```text
wayfare ai admisions/            # repo root (pnpm workspace)
├── .claude/                     # this file, settings.json, skills/, docs/ (handoff, feature map, gotchas, remaining work)
├── backend/                     # @wayfare/backend — NestJS API + worker   (README.md, .claude/CLAUDE.md, .claude/skills/)
│   ├── src/
│   │   ├── main.ts              # HTTP entrypoint (global prefix /api/v1)
│   │   ├── worker.ts            # pg-boss worker entrypoint (worker.module.ts)
│   │   ├── app.module.ts, app.setup.ts
│   │   ├── config/              # zod-validated env
│   │   ├── common/              # decorators, filters, pipes, http helpers, types
│   │   ├── database/            # drizzle module, schema/<domain>.ts, migrations/ (0000–0009)
│   │   ├── modules/<domain>/    # audit, auth, profiles, documents, verification, catalog,
│   │   │                        # matching, roadmap (attestation + tasks), billing
│   │   ├── ai/                  # LlmClient port, providers (gemini, fake), agents/document-analysis
│   │   ├── jobs/                # job names, payload schemas, cron schedules, handlers, pg-boss queue
│   │   ├── storage/             # ObjectStorage (S3/MinIO), MalwareScanner port, magic-byte sniffing
│   │   ├── scripts/             # create-admin
│   │   └── health/
│   ├── scripts/                 # migrate.mjs, llm-check.mjs
│   └── test/                    # e2e (*.e2e-spec.ts, PGlite), factories/, helpers/ (fakes)
├── frontend/                    # @wayfare/frontend — Next.js   (README.md, AGENTS.md, .claude/CLAUDE.md, .claude/skills/)
│   └── src/
│       ├── app/                 # routes: (auth) (student) (admin)/admin
│       ├── components/ui/       # primitives (Button, TextField, StatusTag, SourceBadge…)
│       ├── features/<domain>/   # auth, profile, documents, catalog, matching, billing, roadmap
│       └── lib/                 # api client (server-only), auth (session cookie), forms helpers
├── shared/                      # @wayfare/shared — zod contracts, enums, API types   (README.md)
├── scripts/                     # setup.mjs, doctor.mjs, docker-check.mjs, create-bucket.mjs
├── docs/                        # living documentation (keep updated) + PHASE_2_BACKLOG.md + samples/
└── docker-compose.yml           # local Postgres+pgvector (5434) and MinIO (9000/9001)
```

Create folders only when the first file needs them. Don't pre-create empty structure.

## 6. Commands (run from repo root)

```bash
pnpm install --frozen-lockfile   # pnpm 12 (version pinned in package.json); dependency build scripts stay blocked
pnpm run setup               # first time: env files, Docker services, shared build, migrations
pnpm run doctor              # diagnose a broken local setup
pnpm run db:up               # start local Postgres + MinIO
pnpm run db:migrate   # apply new migrations
pnpm run build:shared        # build contracts once (or `pnpm run dev:shared` to watch)
pnpm run dev:api             # NestJS on :4000  → http://localhost:4000/api/v1/health
pnpm run dev:web             # Next.js on :3000
pnpm run dev:worker          # pg-boss worker: document analysis, source re-verification, cleanup
pnpm run llm:check           # checks LLM_PROVIDER / LLM_MODEL / LLM_API_KEY with one tiny request
pnpm run typecheck && pnpm run lint && pnpm test   # must pass before every commit
pnpm run test:e2e
```

## 7. Coding standards

- TypeScript `strict` everywhere. No `any` (use `unknown` + narrowing). No non-null `!` without a comment.
- **Validate at every boundary with zod**: HTTP input, env, queue payloads, LLM output, file metadata.
  Schemas that cross the wire live in `@wayfare/shared`; infer types from schemas, don't duplicate.
- Naming: files `kebab-case.ts`; classes `PascalCase`; vars/functions `camelCase`; DB `snake_case`;
  constants `SCREAMING_SNAKE`. React components `PascalCase.tsx`.
- Backend imports use explicit `.js` extensions (ESM / nodenext).
- Small modules with one responsibility. Controllers are thin; services hold logic; repositories
  hold queries. No query builders in controllers or services.
- Prefer pure functions for domain logic (matching, rules evaluation, completeness scoring) so they
  are trivially unit-testable.
- No premature abstraction: extract a shared helper on the **third** use, not the first.
- Comments explain *why*, not *what*. Link the PDF section when a rule comes from it.
- Dates: store `timestamptz` in UTC; display in the user's zone (default Asia/Karachi). Money: integer minor units + ISO currency.
- User-facing copy: direct and plain. Never "90% chance". Always "meets / doesn't meet / uncertain — here's why."

## 8. Frontend guidelines (details: skill `frontend-development`)

- **Read `frontend/AGENTS.md` and the relevant guide in `frontend/node_modules/next/dist/docs/`
  before writing Next.js code** — Next 16 differs from older training data (`cacheComponents`, typed
  `LayoutProps`/`PageProps`, etc.).
- Server Components by default; `"use client"` only for interactivity, at the leaf.
- Data comes from the API via `lib/api` (server-only). Never import backend code or touch the DB.
- Design tokens only (`globals.css`, light + dark "glass" theme): ink, teal (accent), on-teal, brass,
  rust (urgency only), paper, surface, line, status-*. Never `bg-white`/`text-white`.
  Inter everywhere (`font-display` for headings), mono for data labels (deadlines, confidence).
- Every AI-generated or fact-bearing value renders with a visible source/confidence indicator.
- Row-cards over dense tables on mobile. Accessible by default (labels, focus states, contrast).

## 9. Backend guidelines (details: skill `backend-development`)

- One Nest module per domain. Module exports a service interface; other modules never reach into
  its repository or tables.
- Guards: `SessionGuard` (session) → `RolesGuard` (`student | counselor | org_admin | platform_admin`)
  → ownership checks in the service (a student only sees their own profile/documents).
- Long work (document analysis, re-verification, roadmap generation) goes through the queue — never
  block an HTTP request on an LLM call longer than a few seconds.
- Every state change on fact-bearing data writes a `verification_logs` row; every privileged action
  writes an `audit_logs` row.

## 10. Database guidelines (details: skill `database-design`)

- Drizzle schema in `backend/src/database/schema/<domain>.ts`; one migration per ticket; migrations
  are forward-only and committed. Never edit an applied migration.
- UUID v7 PKs (app-generated), `created_at`/`updated_at` `timestamptz not null default now()`.
- FKs always declared and indexed. `on delete` chosen deliberately (restrict for facts; cascade for owned child rows).
- Fact-bearing tables: `source_id uuid not null references sources(id)`.
- Use Postgres enums for stable sets; `jsonb` only for genuinely schemaless data (with a zod schema for it).

## 11. API standards (details: `docs/API_DOCUMENTATION.md`)

- REST, JSON, prefix `/api/v1`, plural resource nouns, kebab-case paths.
- Errors: `{ "error": { "code", "message", "details?", "requestId" } }` with correct HTTP status.
- Cursor pagination (`?cursor=&limit=`), max 100.
- Fact-bearing responses embed `source: { url, lastVerifiedAt, nextVerificationDue, confidence, isStale, hasConflict }`.
- Mutations that charge money or enqueue expensive work accept an `Idempotency-Key` header.

## 12. Security

- Documents (passports, transcripts) are PII: private bucket, SSE-KMS, short-lived presigned URLs,
  object keys never derived from user input, MIME + size + magic-byte checks, virus scan before processing (when added).
- Sessions in httpOnly, Secure, SameSite=Lax cookies. CSRF protection on cookie-authenticated mutations.
- Secrets only in env; `.env*` (except `.env.example`) never committed or read into prompts.
- Never send document contents to the LLM without the user's consent shown in the UI; never log
  document contents, extracted PII or full LLM prompts in production logs.
- Rate-limit auth, upload and AI endpoints. Least-privilege IAM for S3 and DB.
- Respect robots.txt / ToS for source research; store structured facts, not copied content.

## 13. Testing requirements (details: skill `testing`)

- Every ticket ships with tests: unit tests for domain logic, e2e for each new endpoint
  (happy path + auth/RBAC failure + validation failure), component tests for non-trivial UI.
- Mandatory regression tests for the product rules: no numeric probability in any match payload;
  stale/conflicting sources surface as such; low-confidence extractions are flagged; attestation
  output changes when rules data changes (not code).
- AI agents: tests run against recorded fixtures with a fake `LlmClient` — no live LLM in CI.

## 14. Git conventions

- Trunk-based: `main` is always deployable. Branch per ticket: `feat/T01-auth-rbac`, `fix/…`, `chore/…`, `docs/…`.
- Conventional Commits: `feat(auth): add session guard`, `fix(matching): …`, `chore(deps): …`.
- Small PRs (one ticket or less). PR description: what, why, how tested, screenshots for UI,
  migration notes. Checklist in skill `code-review`.
- Don't commit or push unless the user asks.

## 15. Working style with Wahaj

- He's a senior full-stack engineer (React/Next/TS/Nest/Postgres/AWS): skip basics, give
  production-quality TypeScript, explain trade-offs only where there's a real choice.
- The **First 10 development tickets** are done. Take new work from `.claude/docs/REMAINING_WORK.md`
  (P0 first) and deliver each item like a ticket: schema/migration → API → UI → tests, update docs, then
  name the next item (skill `ticket-workflow`).
- Reply to Wahaj in **Roman Urdu** (Latin letters) even when he writes in Hindi/Urdu script; repo docs stay English.
- Never read or print `.env` files or keys; only SAMPLE documents on the free Gemini tier. He pushes code himself.
- When something breaks, ask for the **exact error and file** before guessing (skill `debugging`).
- Don't change, remove or reinterpret business requirements without discussing first.

## 16. Skills (in `.claude/skills/`) — use them whenever relevant

| Skill | Use when |
|---|---|
| `architecture` | Adding a module, choosing a library, cross-cutting design, ADRs |
| `fullstack-development` | A feature spans shared → backend → frontend |
| `frontend-development` | Any Next.js / React / Tailwind work |
| `backend-development` | Any NestJS module, controller, service, guard, job |
| `database-design` | Schema, migrations, indexes, queries |
| `knowledge-verification` | Sources, freshness, conflicts, attestation rules, admin verification |
| `ai-agents` | Building or changing any LLM-backed agent |
| `testing` | Writing or fixing tests |
| `debugging` | Something is broken |
| `code-review` | Before finishing a ticket or reviewing a diff |
| `ticket-workflow` | Starting or finishing a development ticket / backlog item |
| `project-onboarding` | First session on this repo; "what's done / what's left" |
| `local-setup` | Running, moving or troubleshooting the project on a machine |
| `verified-data-entry` | Entering real programs, requirements, rules, deadlines, attestation steps |

Workspace skills (load automatically when working in that folder): `frontend/.claude/skills/frontend-feature`
(add a page/form/server action) and `backend/.claude/skills/backend-feature` (add a module, endpoint,
migration, job, e2e test).

## 17. Keep docs current

After each ticket update: `docs/IMPLEMENTATION_PROGRESS.md` (always), `docs/DATABASE_SCHEMA.md`
(schema changes), `docs/API_DOCUMENTATION.md` (endpoints), `docs/ARCHITECTURE.md` (decisions),
`docs/PHASE_2_BACKLOG.md` + `.claude/docs/REMAINING_WORK.md` (tick closed items), and
`.claude/docs/FEATURE_MAP.md` / `GOTCHAS.md` when routes change or a new trap is found.
