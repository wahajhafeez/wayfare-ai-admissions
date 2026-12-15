# Wayfare backend — Claude instructions (`backend/`)

This file adds backend specifics to the root `.claude/CLAUDE.md` (product rules, stack, standards — those
still apply in full). New to the project? Read `.claude/docs/HANDOFF.md` at the repo root first.

## What this is
NestJS **12** (ESM, `nodenext` — relative imports end in `.js`), TypeScript strict, Drizzle ORM on
PostgreSQL 17 + pgvector, pg-boss queue (schema `pgboss`), S3-compatible storage (MinIO locally), one LLM
provider behind `LlmClient` (Gemini in development). The same code boots twice:
- `src/main.ts` → HTTP API on `PORT` (4000), global prefix `/api/v1`, shared setup in `app.setup.ts`.
- `src/worker.ts` → job consumers + cron schedules (no HTTP).

It owns auth/RBAC, all domain logic, the rules engine, AI agents, storage and jobs. It imports contracts
from `@wayfare/shared` (build it first: `pnpm run build:shared`).

## Map
| Path | What |
|---|---|
| `src/config/env.ts` | zod env schema (boot fails on invalid env); `loadEnvFile()` |
| `src/common/` | `@Public()`, `@Roles()`, `@CurrentAuth()`, `ZodValidationPipe`, error filter (`{ error: { code, message, details?, requestId } }`), request id |
| `src/database/` | `DatabaseModule` (`DATABASE` token, `Database`/`Tx` types), `schema/<domain>.ts`, `migrations/` 0000–0008 (forward-only), `pg-errors.ts` |
| `src/modules/auth` | sign-up/in/out/me, `SessionGuard` (global), `RolesGuard` (global), argon2id, session tokens |
| `src/modules/audit` | `AuditService.record(...)` — every privileged action |
| `src/modules/profiles` | profile, education records, test scores, `completeness.ts` (pure) |
| `src/modules/documents` | presigned upload/complete/download/delete, analysis request + extraction review |
| `src/modules/verification` | sources, `verification_logs` (append-only), conflicts, `page-fetcher.ts`, `source-check.service.ts` |
| `src/modules/catalog` | countries, portals, universities, programs, requirements (+ `rule`), English requirements, deadlines; verification queue |
| `src/modules/matching` | `matcher.ts` (pure, deterministic), shortlist |
| `src/modules/roadmap` | `engine.ts` (pure: `resolveChecklist`, `generatePlan`), attestation steps/rules admin, roadmap + tasks |
| `src/modules/billing` | `PaymentProvider` port (`DevPaymentProvider`), checkout with Idempotency-Key, entitlements, `requireAssessment` (402) |
| `src/ai/` | `LlmClient` port, `providers/` (gemini, fake), `agents/document-analysis/` (prompt, zod schema, validate, fixtures) |
| `src/jobs/` | `JOBS`, payload schemas, `JOB_SCHEDULES`, `JobHandlers`, pg-boss queue |
| `src/storage/` | `ObjectStorage` (S3), `MalwareScanner` port (`none` refused in production), magic-byte `sniff` |
| `src/scripts/create-admin.ts` | `ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… pnpm run admin:create` |
| `scripts/` | `migrate.mjs` (clear errors), `llm-check.mjs` (retries 5xx) |
| `test/` | e2e on **PGlite** with real migrations: `helpers/test-app.ts` (`createTestApp`), fakes (storage, job queue, page fetcher), `factories/` (`signUpStudent`, `signUpAdmin`, `seedProgram`, `setUpStudent`) |

Full endpoint list: `.claude/docs/FEATURE_MAP.md` and `docs/API_DOCUMENTATION.md`. Tables: `docs/DATABASE_SCHEMA.md`.

## Rules specific to this codebase
- Controllers thin (guards, zod pipe, map); services hold logic and **ownership checks**; repositories hold
  all Drizzle queries. Modules talk through exported services only (ADR-012).
- Admin endpoints live under `/admin/*` with `@Roles('platform_admin')`; lists return `{ data, nextCursor }`
  (UUID v7 cursor, newest first, max 100).
- Fact-bearing writes: the change + a `verification_logs` row + an `audit_logs` row in **one
  `db.transaction`**, passing `tx` to every repository call inside (a global `db` call inside a transaction
  deadlocks PGlite tests). Facts are never hard-deleted — `retired_at` / status.
- Fact responses embed `source { id, url, title, type, confidence, status, lastVerifiedAt,
  nextVerificationDue, isStale, hasConflict }` — build it via `SourcesService.refsByIds`, don't recompute.
- Non-create POSTs return 200 (`@HttpCode(200)`). Charging/expensive mutations require `Idempotency-Key`.
- LLM calls only inside narrow agents, only from the worker, output zod-validated, low confidence flagged.
  Never log document contents, extracted PII or prompts. Tests use `FakeLlmClient` + fixtures.
- Attestation and requirement rules are **data** (jsonb validated by shared zod schemas). No
  authority/board branching in code. Matching never converts grades and never produces a number.

## Commands (from repo root)
```bash
pnpm run dev:api                                  # API with watch
pnpm run dev:worker                               # worker with watch
pnpm run db:migrate                    # apply migrations
pnpm --filter @wayfare/backend run db:generate                   # drizzle-kit: new migration from schema changes (review the SQL!)
pnpm --filter @wayfare/backend run typecheck
pnpm --filter @wayfare/backend run lint                          # oxlint (use --format=default if it prints nothing)
pnpm --filter @wayfare/backend run test                          # unit (src/**/*.spec.ts)
pnpm run test:e2e                      # e2e, ~2 min
pnpm run llm:check                                # verify LLM key/model (never print the key)
```

## Status and what's left (backend)
Done: T1–T10 APIs, worker jobs, 62 unit + 74 e2e tests. Left (see `.claude/docs/REMAINING_WORK.md`):
- Real payment provider + signed webhook `POST /billing/webhook/:provider` → existing `markPaid` (D4).
- TOEFL 1–6 scale in `TEST_SCORE_RULES` + matcher; copy confirmed extractions into the profile.
- Program "re-verified → active" action; per-section page hashing; rule-drafting agent (admin approval).
- Production: hosting (D5), storage/KMS (D10), malware scanner (D9), email + verify/reset (D6), paid LLM,
  revoke update/delete on `audit_logs` for the app role, rate-limit review.

Recipe for new backend work: skill `backend-feature` (`backend/.claude/skills/`). General rules: root
skills `backend-development`, `database-design`, `ai-agents`, `knowledge-verification`, `testing`.
