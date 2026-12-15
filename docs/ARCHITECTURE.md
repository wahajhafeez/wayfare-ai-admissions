# Wayfare — Architecture

Status: **v0.2 — T1–T3 shipped (2026-11-17).** Update the decision log whenever a decision changes.

## 1. Decision: Next.js frontend + separate NestJS backend (monorepo)

### Options evaluated
**A. Single Next.js app** (Route Handlers / Server Actions as the backend).
**B. Next.js frontend + NestJS backend** in one pnpm-workspace repo with a shared contracts package.

### Why B
| Requirement in the PDF | Single Next.js | Next.js + NestJS |
|---|---|---|
| Queue-based scheduled re-verification (§10, §13) and async document analysis (§11) | Needs a long-running worker anyway — a second process outside Next with no structure | Same Nest codebase boots a `worker.ts` entrypoint sharing modules, DI and config |
| Breadth of domain: 6 domains, RBAC (student / counselor / org admin / platform admin), rules engine, verification + audit logs, ~9 agents | Logic spreads across route handlers and actions; boundaries by convention only | Modules, DI, guards, interceptors and pipes map 1:1 onto domains and cross-cutting rules |
| Future clients: native mobile apps, consultant SaaS (§10, §16) | API shape coupled to the web UI | Stable, versioned `/api/v1` any client can use |
| Document PII, S3 and LLM credentials | Credentials live in the same deployable as the UI | Only the API holds secrets; web is a thin BFF |
| Team skill (NestJS experience) | — | Direct fit |

Trade-offs accepted: two deployables and a network hop; contract drift risk (mitigated by
`@wayfare/shared` zod schemas parsed on both sides); slightly more local setup (mitigated by
root scripts + docker-compose). If the API ever needs to be split further, Nest modules are the seams.

### What we deliberately did not add
No Redis (pg-boss on Postgres), no separate vector DB (pgvector), no Turborepo/Nx (pnpm
workspaces are enough at this size), no GraphQL, no microservices, no agent framework.

## 2. System overview

```text
                 ┌────────────────────────────── Browser ──────────────────────────────┐
                 │  Next.js 16 (RSC, server actions) — UI + thin BFF, no business logic │
                 └───────────────┬───────────────────────────────────▲─────────────────┘
                                 │ HTTPS, Bearer session token       │ presigned PUT/GET
                                 ▼                                   │
┌──────────────────────── NestJS 12 — @wayfare/backend ────────────────────────┐   ┌───────────────┐
│  main.ts (HTTP /api/v1)                         worker.ts (pg-boss consumers) │──▶│ Object storage│
│  auth · profiles · documents · catalog · verification · attestation ·        │   │ S3 (SSE-KMS)  │
│  matching · roadmap · tasks · billing · admin       ai/ (LlmClient + agents)  │   └───────────────┘
└──────────────┬───────────────────────────────────────────────┬───────────────┘
               │ Drizzle                                        │ one LLM provider
               ▼                                                ▼
   ┌──────────────────────────────┐                   ┌──────────────────┐
   │ PostgreSQL 17                │                   │ LLM API          │
   │ relational + pgvector +      │                   └──────────────────┘
   │ pg-boss queue schema         │      Research pipeline: scheduled re-verification of
   └──────────────────────────────┘      official sources (universities, HEC/IBCC/MOFA, portals)
```

## 3. Components

### Frontend (`frontend/`)
Next.js App Router with React Server Components. Route groups: `(marketing)`, `(auth)`,
`(student)`, `(admin)`. Calls the API from the server (`lib/api`, `server-only`), sending the
session token from its httpOnly cookie as a bearer token (ADR-006); parses every response with
shared zod schemas. Session reads happen inside `<Suspense>` (cacheComponents). Design tokens per PDF §9 in
`globals.css`. No DB/S3/LLM access.

### Backend (`backend/`)
NestJS (ESM). One module per domain, each owning its tables. Global: zod validation pipe, error
filter (envelope with `requestId`), session + roles guards, request logging. Two entrypoints:
- `main.ts` — HTTP API.
- `worker.ts` — application context without HTTP; registers job handlers (`document.analyze`,
  `source.reverify`, `roadmap.generate`, `reminder.email`). Deployed as a separate process.

### Shared (`shared/`)
`@wayfare/shared`: zod schemas, enums (e.g. `MatchVerdict`, `Confidence`) and inferred types. No
framework code, no side effects. Built to `dist/` with `tsc`.

### Data
PostgreSQL 17 + pgvector. Drizzle ORM + drizzle-kit SQL migrations. pg-boss uses its own schema in
the same database. See `DATABASE_SCHEMA.md`.

### AI layer (PDF §11)
`LlmClient` port with one provider adapter. Narrow agents: Document Analysis, University Research
(admin-side drafts), Eligibility/Matching, Scholarship, Roadmap, Deadline, CV, Motivation Letter
(could-have), Admissions Copilot (should-have, retrieval-grounded). Each: typed input → structured
zod output → deterministic validation → confidence flags → persisted with prompt version.
Human/admin review gates anything entering the knowledge base.

### Verification & attestation
Every fact-bearing row → `sources`. Re-verification job detects changes by content hash and routes
them to admin review; conflicts are flagged, never auto-resolved. Attestation checklist =
`resolveChecklist(profile, rules, steps)` pure function over rules data.

## 4. Key flows

**Document upload & analysis (T3–T4)**
1. Web requests upload → API validates type/size, creates `documents` row (`pending_upload`), returns presigned PUT.
2. Browser uploads directly to S3. Web calls `POST /documents/:id/complete`.
3. API verifies object (size, MIME, magic bytes, sha256), sets `uploaded`, enqueues `document.analyze`; returns 202.
4. Worker: Document Analysis Agent → validated extraction with per-field confidence →
   `document_extractions`; low confidence → `needs_review`. Profile completeness recomputed.
5. Web polls / revalidates the document status resource.

**Scheduled re-verification (T6)**
Cron job enqueues `source.reverify` for sources due soon → fetch → hash compare → unchanged: bump
dates; changed: mark facts `needs_reverification`, create admin review item; all steps logged.

**Matching (T7)**
Load profile (education, test scores, documents) + structured program requirements (with sources)
→ per-requirement verdict `meets | does_not_meet | uncertain` + reason → overall bucket (highly /
potentially / not-yet compatible) → persisted `match_results`. Stale/conflicting requirement →
`uncertain` with the reason.

## 5. Environments & deployment (proposed — open decision)
Local: docker-compose (Postgres+pgvector, MinIO). Hosted candidates: web on Vercel; API + worker
as two services on AWS (ECS Fargate / App Runner) or Fly/Railway; managed Postgres with pgvector
(RDS / Neon / Supabase); S3 with SSE-KMS. Choose before first deploy.

## 6. Open decisions
| # | Decision | Needed by | Notes |
|---|---|---|---|
| ~~D1~~ | ~~Auth approach~~ | ✅ T1 | **Decided 2026-11-04:** API-owned DB sessions — see ADR-006 |
| ~~D2~~ | ~~LLM provider~~ | ✅ T4 | **Decided 2026-11-23:** Gemini (`gemini-3.5-flash`) for development, free tier — see ADR-013. Paid provider to choose before launch |
| ~~D3~~ | ~~OCR strategy~~ | ✅ T4 | **Decided 2026-11-23:** no separate OCR; the model reads PDFs and scans directly (ADR-013). Revisit if real Pakistani transcripts read poorly |
| D4 | Payment provider for PKR | Before charging real money | T10 shipped with a `PaymentProvider` port + test-mode provider (ADR-019). Verify which providers support Pakistani merchants/cards (local gateways vs. merchant-of-record) — not verified here |
| D5 | Hosting | First deploy | See §5 |
| D6 | Email provider | Reminders (should-have) | Transactional email for verification + reminders |
| D7 | MVP country set | T5 | ✅ Decided 2026-11-25: **Germany + Netherlands only**. More countries later are new `countries` rows plus verified data, no code change |
| ~~D8~~ | ~~Matching core~~ | ✅ T7 | **Decided 2026-11-26:** deterministic rules over structured requirements; the LLM may only draft a rule from requirement text for admin review — see ADR-017 |
| D9 | Malware scanning of uploads | First deploy (port + production guard done in T4) | Options: S3-event-triggered ClamAV scanner, a managed scanning service, or scanning in the worker before analysis. Files are never rendered inline, which limits but doesn't remove the risk |
| D10 | Storage provider + region | First deploy | AWS S3 (EU region, e.g. Frankfurt, close to DE/NL partners) vs. other S3-compatible storage; consider data-residency expectations for Pakistani users' documents |

## 7. Decision log

### ADR-001 — Next.js + NestJS monorepo (2026-11-03)
Context: §1. Decision: option B with a pnpm workspace (npm workspaces until 2026-12-13) (`frontend`, `backend`, `shared`).
Consequences: two deployables; shared contracts mandatory; worker shares backend code.

### ADR-002 — Postgres-only infrastructure for MVP (2026-11-03)
pgvector for embeddings and pg-boss for jobs; no Redis or vector DB until measured need.

### ADR-003 — Drizzle ORM (2026-11-03)
Native pgvector column type, SQL-first migrations that are readable in review, full TS inference,
no codegen step. Alternative Prisma rejected for MVP: vector columns need `Unsupported` + raw SQL.

### ADR-004 — Zod as the single validation layer (2026-11-03)
Shared between apps; used for HTTP, env, queue payloads and LLM output. No class-validator.

### ADR-005 — Vitest + hoisted tooling (2026-11-03)
Nest 12 scaffolds Vitest; using it everywhere means one runner. TypeScript, Vite, Vitest hoisted to
the root to avoid version drift. pnpm 12 only since 2026-12-13 (company security rule 5.0); all versions are pinned exactly.

### ADR-006 — API-owned database sessions with bearer tokens (2026-11-04)
Context: D1. Options were API-owned sessions, Better Auth inside Nest, or a hosted IdP.
Decision: the NestJS API owns auth. Passwords are hashed with argon2id (OWASP minimum params).
Sign-in/up returns an opaque 256-bit token; only its SHA-256 is stored in `sessions` (absolute
30-day expiry, revocable by deleting the row). The API authenticates **only** via
`Authorization: Bearer <token>` — browsers never call it directly, so there is no CORS and no
cookie-CSRF surface on the API. The web app stores the token in an httpOnly, Secure,
SameSite=Lax cookie (`__Host-wf_session` in production) and forwards it server-side; Next.js
Server Actions' built-in origin check covers CSRF on the web side.
Guards: global `SessionGuard` (everything authenticated unless `@Public()`) → global `RolesGuard`
(`@Roles(...)`). Sign-in/sign-up are rate-limited per IP (`@nestjs/throttler`).
Consequences: future mobile clients reuse the same bearer flow; no third-party dependency or
vendor cost; we own email verification and password reset (deferred until the email provider,
D6, is chosen). Behind the BFF, per-IP rate limiting needs `TRUST_PROXY_HOPS` and a forwarded
client IP, otherwise all users share one bucket.

### ADR-007 — PGlite for backend e2e tests (2026-11-04)
E2E tests boot the real `AppModule` against PGlite (in-process Postgres 17 + pgvector, WASM) with
the real migrations applied, so `pnpm run test:e2e` needs no Docker and each suite gets an empty,
isolated database. Trade-off: the driver differs from production (`node-postgres`); the SQL and
query builder are identical. Add a docker-backed CI job against real Postgres before first deploy.

### ADR-008 — Grades stored exactly as stated, never converted (2026-11-04)
Context: Pakistani transcripts and certificates report results as CGPA on different scales,
percentages, board marks (obtained/total), divisions, or per-subject letter grades (O/A levels).
Decision: `education_records` stores the scheme plus raw values (`grade_value`, `grade_scale`,
`division`, `subjects`), validated per scheme by the shared zod schema and a DB check
(value ≤ scale). No normalization to a common scale at write time.
Consequences: the student's data stays faithful to their documents, so it can later be compared
with what Document Analysis extracts (T4). Any conversion (e.g. the modified Bavarian formula for
Germany) lives in matching (T7), cites a Source, and yields `uncertain` when no verified rule applies.

### ADR-009 — Completeness computed on read (2026-11-04)
`computeCompleteness()` is a pure function in the profiles module, run on every profile read; no
stored percentage to drift. Applicable items depend on the target degree. The UI states that it
measures profile completeness, not admission odds.

### ADR-010 — Direct-to-bucket uploads, verified server-side (2026-11-17)
Decision: the browser `PUT`s files straight to the private bucket on a 10-minute signed URL
(`content-type` and `content-length` signed); the API never streams uploads. Completion is a separate
call where the API reads the stored object back and decides: exists, size equals the declared size,
magic bytes are PDF/JPEG/PNG (the detected type replaces the browser's label), then stores sha256.
Anything else is deleted and marked `rejected`. Downloads are 5-minute signed GETs that force
`attachment`. Storage sits behind an `ObjectStorage` port (S3 adapter for MinIO and AWS; an in-memory
fake in tests).
Why: keeps 10 MB files and slow mobile connections off the API, and doesn't trust the client —
signatures alone aren't relied on.
Gotcha (fixed): AWS SDK v3 adds a default CRC32 checksum to `PutObject`; when presigning, that
checksum is of an empty body and S3 rejects every browser upload. The client sets
`requestChecksumCalculation: 'WHEN_REQUIRED'`.
Production setup (not code): bucket with Block Public Access, default SSE-KMS encryption, a CORS
rule allowing `PUT` from the web origin with `content-type`, a lifecycle rule expiring orphaned
objects, and an IAM role limited to `s3:PutObject/GetObject/DeleteObject` on `documents/*`.
Malware scanning before T4 analysis is still to do (open decision D9).

### ADR-011 — Local object storage image (2026-11-17)
Context: MinIO removed `minio/minio` and `minio/mc` from Docker Hub and stopped anonymous pulls from
quay.io (Sept 2026); `pnpm run db:up` failed with "pull access denied". Local dev only — production
storage is still open decision D10.
Decision: run Chainguard's build of the same MinIO server (`cgr.dev/chainguard/minio:latest`, as root
for the named volume) and create the bucket with `scripts/create-bucket.mjs` (AWS SDK, localhost
endpoints only) instead of an `mc` container.
Alternatives: SeaweedFS / Garage (different server, CORS and signature behaviour to re-verify);
third-party mirrors of the old images (untrusted); s3rver (doesn't enforce presigned signatures).
Consequences: identical S3 behaviour for the T3 upload flow. The free Chainguard plan publishes only
`latest`; pin by digest if reproducibility matters. Upstream MinIO community edition is unmaintained,
which is acceptable for local dev but rules it out for production.

### ADR-012 — Module boundaries: services only, one documented read exception (2026-11-17)
Context: `DocumentsService` called `ProfilesRepository` directly, and completeness reads the
`documents` table from `ProfilesRepository` — both against "a module owns its tables".
Decision: `ProfilesModule` exports only `ProfilesService`, which exposes `ensureProfileId`,
`findProfileId`, `ownsEducationRecord`, `ownsTestScore` for other modules. The read-only `documents`
projection used by `computeCompleteness` stays in `ProfilesRepository`, because routing it through
`DocumentsService` would create a circular module dependency (documents already depends on profiles).
Consequences: no module reaches into another's repository. Read-only cross-module projections are
allowed only when the alternative is a dependency cycle, and must be named here. Revisit when T4 adds
`document_extractions` (an explicit event or a completeness read model may replace it).

### ADR-013 — One LLM provider behind `LlmClient`; Gemini for development (2026-11-23)
Context: D2/D3. Wahaj wants a free provider while building. Options checked: Claude API (paid), Gemini API (free
tier for Flash models, available in Pakistan), xAI Grok (billed per token; free credits only with data sharing), Groq
(free, but its vision model was retired and it takes no PDFs).
Decision: `LlmClient` port in `src/ai/`; `GeminiLlmClient` via `@google/genai` with `responseJsonSchema` and
temperature 0; output always re-parsed with zod. `LLM_PROVIDER=gemini|fake`, `LLM_MODEL` (default
`gemini-3.5-flash`), `LLM_API_KEY`. No separate OCR (D3). SDK retries off — the job queue owns retries.
Consequences: Gemini's free tier lets Google use submitted content, so only synthetic SAMPLE documents until launch;
a paid tier (Gemini paid or another provider) is chosen before real students upload. Switching provider = one adapter
+ env, no agent changes. `pnpm run llm:check` verifies the key and model with a tiny request.

### ADR-014 — pg-boss jobs and a separate worker process (2026-11-23)
Decision: `QueueModule.forRoot('api')` only enqueues (no supervision or cron); `worker.ts` boots `WorkerModule`
(same modules, no HTTP), registers a handler per job via `JobHandlers` (exhaustive by type) and the cron schedule.
Payloads are zod-validated on enqueue and on pickup. Handlers leave records in a final state on the last attempt and
rethrow only transient errors (`LlmTransientError`) for retry. pg-boss lives in its own `pgboss` schema.
In development the worker builds to `dist-worker/` (`tsconfig.worker.json`) so its watcher never deletes the API's `dist/`.
Tests use an in-memory `FakeJobQueue` and call handlers directly.

### ADR-015 — Catalog and sources: `sources` pulled into T5, verification owns them (2026-11-25)
Decision: T5 creates the `sources` table (status, freshness dates, confidence, unique URL) so every catalog fact has a
not-null `source_id … on delete restrict` from day one; `verification_logs`, `fact_conflicts` and the re-verification
job stay in T6. `VerificationModule` owns `sources` and exports only `SourcesService` (`assertCitable`, `refsByIds`);
`CatalogModule` never queries `sources` itself — it batch-loads refs, so source freshness (`isStale`) is computed in
one place. Admin CRUD lives under `/api/v1/admin/*` (platform_admin); student catalog reads arrive with T7 under
`/api/v1/programs`. Programs and sources are retired via `status`; program facts via `retired_at` — nothing is
deleted, so future match results and history keep pointing at real rows. Requirements are stored as the source states
them (`description`); the typed `rule` predicate stays null until D8 is decided in T7. No catalog data is seeded:
facts enter only through the admin tool, each with a source an admin checked (research tasks, PDF §20).

### ADR-016 — Verification history, conflicts and automatic re-verification (2026-11-25)
Decision: every change to a source or fact writes an append-only `verification_logs` row in the same transaction as the
change and its audit row (a DB trigger rejects UPDATE/DELETE on the log). Conflicts (`fact_conflicts`) are flagged by an
admin with both values and both sources, surface as `hasConflict` on that fact only, and are resolved with a required
note; neither flagging nor resolving ever edits the fact. The worker re-checks due sources every 6 hours
(`source.reverify-scan` → `source.reverify`): it fetches the page with a `PageFetcher` port (robots.txt respected,
timeouts, size cap) and compares a SHA-256 of the page's visible text. First check records a baseline; unchanged moves
the dates forward by the window the admin chose; changed marks the source `change_detected` and its active programs
`needs_reverification` and stops there — an admin re-checks and fixes facts. Repeated failures or a robots.txt block
mark it `unreachable`. `JobHandlers` composes the verification and catalog services so neither module depends on the
other's jobs. Trade-off: hashing whole-page text can flag cosmetic edits (news tickers, dates in footers); a false
alarm costs an admin a re-check, a missed change could cost a student a deadline, so we accept it. Per-section
selectors can come later. Pages are fetched by the worker, so production needs outbound HTTPS from the worker only.

### ADR-017 — Deterministic matching, computed on read (2026-11-26)
Decision (D8): verdicts come from pure functions comparing the student's stated facts with typed requirement rules
(`requirements.rule`). A requirement without a rule, a grade on another scale, a different English test or TOEFL scale,
a waiver, or a conflicting source is `uncertain` with a reason — never guessed. Buckets are derived from verdicts, no
score exists. Matches are computed on every read (small catalog, cheap) instead of stored `match_results`; history
storage is a Phase 2 item if analytics need it. Trade-off: admins must write rules by hand from the source; an LLM may
later draft rules for admin review, never decide a verdict.

### ADR-018 — Attestation rules engine and roadmap generation (2026-11-26)
Decision: attestation steps (with sources) and the rules that trigger them are rows. Conditions are AND-ed, list values
OR-ed, rules are retired with `active_to` and replaced, never edited in place. `resolveChecklist` and `generatePlan`
are pure; the roadmap is generated on request from the shortlist and the checklist, tasks keep a stable key so
regeneration keeps progress. Processing times are admin-entered estimates and are labelled as such. No LLM in the
roadmap v1: the plan is arithmetic on verified dates, which keeps every date explainable.

### ADR-019 — Payments behind a port; test-mode provider until D4 (2026-11-26)
Decision: `PaymentProvider` port; `DevPaymentProvider` returns an in-app test checkout and is refused when
`NODE_ENV=production`. Checkout requires an `Idempotency-Key` (unique per user) so retries never create two payments;
`markPaid` grants the entitlement once in the same transaction. Price is env config in integer minor units. A real
provider adds a hosted checkout URL and a signed webhook that calls the same `markPaid` path.

