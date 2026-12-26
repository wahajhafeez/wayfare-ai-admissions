# Wayfare — Implementation Progress

Last updated: **2026-12-14** · Phase 1 (Pakistan → Europe MVP) · **All 10 tickets built.** Next: verified data entry + Phase 2 list (`docs/PHASE_2_BACKLOG.md`)

Legend: ✅ done · 🟡 in progress · ⬜ not started · ⛔ blocked

## T0 — Project setup ✅ (2026-11-03)
- Monorepo with a pnpm workspace: `frontend` (Next.js 16.4, React 19, Tailwind v4), `backend`
  (NestJS 12, ESM, Vitest, oxlint), `shared` (`@wayfare/shared`, zod 4).
- Backend `/api/v1` prefix, `GET /health`; shared `MatchVerdict` + `Confidence` contracts.
- Frontend design tokens (PDF §9) and fonts; local infra via `docker-compose.yml`.
- Claude config (`.claude/`: CLAUDE.md, settings.json, 11 skills) and `docs/`.

## T1 — Auth + RBAC scaffold ✅ (2026-11-04)
Decision D1 → ADR-006: API-owned DB sessions, opaque bearer tokens, web stores token in an httpOnly cookie.

- **Schema/migration:** `0000_enable_pgvector`, `0001_t01_auth` — `users`, `sessions`, `audit_logs`, `user_role` enum.
- **API:** `POST /auth/sign-up`, `POST /auth/sign-in`, `POST /auth/sign-out`, `GET /auth/me`.
  Global `SessionGuard` (secure by default, `@Public()` to opt out) → global `RolesGuard` (`@Roles()`).
  argon2id hashing, SHA-256-hashed tokens, timing-equalized sign-in, per-IP rate limit on sign-in/up,
  audit rows for sign-up / sign-in / failed sign-in / sign-out / role grants.
- **Cross-cutting:** zod-validated env (`config/env.ts`, `.env` loaded natively), Drizzle + `pg`
  pool, error envelope filter, `ZodValidationPipe`, `x-request-id`, shared `configureApp()` used by
  `main.ts` and tests, `admin:create` CLI to create/promote a `platform_admin`.
- **UI:** `/sign-up`, `/sign-in` (Server Actions + `useActionState`, accessible fields, inline
  errors), `/dashboard` (session read inside `<Suspense>`, sign-out), `/admin` (platform_admin
  only; 404 for others). Primitives: `Button`, `TextField`, `FormAlert`. Server-only API client
  parses every response with shared schemas.
- **Tests:** shared 5 · backend unit 11 · backend e2e 14 (PGlite, real migrations: sign-up, duplicate
  email, validation, role injection ignored, sign-in, identical 401s, me, sign-out revocation,
  expired session, deleted user, RBAC 403, rate limit 429) · frontend 4. All green; typecheck,
  lint and production builds pass.
- **Smoke-tested live** (built API + `next start` + Postgres-wire PGlite): sign-up → me → bad password →
  dashboard redirect without cookie → dashboard with cookie → admin hidden from student → promote
  via CLI → admin visible → sign-out → token rejected.

**Deferred / follow-ups**
- Email verification and password reset → **T1b**, after D6 (email provider). `email_verified_at` exists already.
- Expired-session cleanup job → with the queue in T4.
- Production: set `TRUST_PROXY_HOPS` and make sure the platform in front of Next.js sets
  `X-Forwarded-For`, or per-IP rate limiting collapses to one bucket. Note: Pakistani mobile
  carriers use carrier-grade NAT, so watch for false 429s and tune `AUTH_RATE_LIMIT_PER_MINUTE`.
- Role-gated pages render 404 UI but return HTTP 200 (the check runs inside a streamed boundary).
  No content leaks; revisit if a true 404 status matters.
- Add a CI job running e2e against real Postgres (docker) before first deploy (ADR-007).

## T2 — Student profile schema + UI ✅ (2026-11-04)
- **Schema/migration:** `0002_t02_profile` — `profiles`, `education_records`, `test_scores` + 8 enums;
  checks for grade ≤ scale, month range, overall-only-when-taken.
- **Grades (ADR-008):** stored exactly as on the student's documents — `cgpa` (value/scale),
  `percentage`, `marks` (obtained/total, as Pakistani boards report), `division`, `letter_grades`
  (per subject). No conversion anywhere.
- **API:** `GET/PUT /profiles/me`, `POST/PUT/DELETE /profiles/me/education-records[/:id]`,
  `POST/PUT/DELETE /profiles/me/test-scores[/:id]`. Student role only; every query scoped to the
  caller's profile (other students' ids → 404); limits 10 qualifications / 5 tests.
- **Completeness (ADR-009):** pure `computeCompleteness()` — plans, secondary, higher secondary,
  prerequisite degree (master/PhD only), English test (taken or booked). Returned with every profile read.
- **UI:** `/profile` with completeness card (links to missing sections), study-plans form
  (DE/NL first; other countries recorded as demand with a "no verified data yet" note), education
  list + add/edit form that adapts to level and grading scheme, English test list + form; student
  nav; dashboard shows % and the next missing item. Primitives: `SelectField`, `ProgressBar`, `StatusTag`.
- **Tests:** shared 15 · backend unit 16 · backend e2e 24 · frontend 8 — all green; typecheck, lint, builds pass.
- **Smoke-tested live:** plans form submitted as a no-JS browser POST through the real Server
  Action → saved via API; invalid submit left data unchanged; profile page renders grades as
  stated; completeness 0% → 60%; dashboard shows next item.

**Follow-ups**
- `awarding_body` is free text; normalize to a board list when the attestation rules engine needs it (T8).
- Course-level transcript detail (credits per subject) will come from Document Analysis (T4), not manual entry.
- Destination list includes non-MVP countries as demand signal — revisit once D7 is decided.

## T3 — Document upload + storage ✅ (2026-11-17)
- **Schema/migration:** `0003_t03_documents` — `documents` (+ `document_type`, `document_status`
  enums), optional links to a qualification or English test, soft delete.
- **Storage (ADR-010):** `ObjectStorage` port; S3 adapter for MinIO/AWS; browser uploads directly
  on a 10-min signed PUT; the API verifies size + magic bytes on completion, stores sha256 and the
  detected type, deletes anything else. Downloads are 5-min signed GETs, always `attachment`.
  Fixed the AWS SDK default-checksum problem that would have broken every presigned upload.
- **API:** `POST /documents`, `POST /documents/:id/complete`, `GET /documents[/:id]`,
  `GET /documents/:id/download-url`, `DELETE /documents/:id`. Student only, owner-scoped (404
  otherwise), 30-document cap, stale pending uploads discarded, every upload/download/delete audited.
- **Completeness:** + `academic_documents`, `english_test_report` (once a test is taken), `passport_document`.
- **UI:** `/documents` — upload form (type, which qualification/test, file pre-check, progress bar,
  "checking file" step), list with status tags, download link (route handler → signed URL), delete.
  Nav link; completeness and dashboard "next step" now link to where each item is fixed.
- **Local infra:** `pnpm run db:up` starts MinIO and creates the private bucket (`scripts/create-bucket.mjs`; was `minio-init` until 2026-11-17).
- **Tests:** shared 18 · backend unit 21 · backend e2e 36 (12 new: roles, signed upload, type/size
  limits, verified completion + sha256, bytes-over-label, disguised file rejected and deleted, size
  mismatch, missing upload, ownership, linking only own records, delete + audit, completeness, cap)
  · frontend 11. All green; typecheck, lint, builds pass.
- **Smoke-tested live** (built API + `next start` + PGlite + s3rver): signed PUT → complete → listed on
  `/documents` with its qualification → download link returns the identical file → HTML disguised as
  PDF rejected and removed from the bucket → completeness updated → delete via the page form removes
  row and object → full audit trail.

**Follow-ups**
- Malware scanning (D9) before T4 processes real files; storage provider/region (D10) before deploy.
- HEIC photos from iPhones aren't accepted yet (students get a clear message); consider server-side conversion later.
- s3rver (used in the smoke test) doesn't enforce presigned signatures, so S3's rejection of
  tampered PUTs wasn't observed here; the API's own size/byte checks cover it regardless.
- A scheduled cleanup for abandoned uploads arrives with the job queue (T4); today it runs on the next upload.

## T4 — Document Analysis Agent v1 ✅ (2026-11-23)
Decisions: D2 → Gemini API (`gemini-3.5-flash`, free tier for development) behind `LlmClient` (ADR-013); D3 → no
separate OCR, the model reads PDFs and scans directly; D9 → `MalwareScanner` port, no-op in development, **refused in
production** by env validation until a real scanner exists. Jobs: pg-boss + `worker.ts` (ADR-014).

- **Schema/migration:** `0004_t04_document_analysis` — `document_extractions` (one row per run; fields jsonb with
  per-field confidence and evidence; model, prompt version, tokens, latency; reviewer) + `confidence` enum +
  `documents.analysis_consented_at`.
- **Queue + worker:** `QueueModule.forRoot('api' | 'worker')`, `JobQueue` port, jobs `document.analyze` (3 retries,
  backoff) and `maintenance.cleanup` (cron every 15 min: expired sessions + abandoned uploads). `pnpm run dev:worker`.
- **AI layer:** `src/ai/` — `LlmClient` port, `GeminiLlmClient` (structured JSON output, transient vs permanent
  errors), `FakeLlmClient` (tests; `LLM_PROVIDER=fake` for local use without a key). Document Analysis Agent:
  versioned prompt (`document-analysis/2026-11-23.1`), loose model schema → deterministic validation (formats, grade ≤
  scale, CGPA scale, percentage ≤ 100, IELTS/TOEFL/PTE/Duolingo bands, dates, missing required fields, type
  mismatch, unreadable) → low confidence = `needs_review`. One repair retry on malformed output. Document text is
  treated as data (prompt-injection rule + validation). Passport/CNIC numbers are never extracted.
- **API:** `POST /documents/:id/analyze` (consent required, 202, idempotent while queued, 20/day per student),
  `GET /documents/:id/extraction`, `PATCH /documents/:id/extraction` (confirm/correct fields). Audit:
  `document.analysis_requested`, `document.analyzed`, `document.analysis_failed`, `document.extraction_reviewed` —
  metadata only, never field values.
- **UI:** `/documents/[id]` — consent form, "being read" with auto-refresh, "What Wayfare read" (confidence per value,
  inline confirm/correct for low confidence, type-mismatch warning, read again). List links: Read with AI / Review
  reading / View reading.
- **Tests:** shared 18 · backend unit 48 · backend e2e 48 · frontend 14 — all green; typecheck, lint, builds pass.
  Fixtures: clean, blurry, wrong type, malformed twice, injected instructions, IELTS bands, transient errors.
- **Smoke-tested live** (Postgres 16 + s3rver, built API + worker + `next dev`): sign-up → signed PUT → complete →
  analyze without consent 400 → with consent 202 → worker picked the pg-boss job → reading stored (`needs_review` with
  the fake provider) → pages render consent, reading and confirm states. pg-boss queues and the cron were created.

**Follow-ups**
- ~~Run `pnpm run llm:check` with a real Gemini key and read SAMPLE documents end to end~~ — done 2026-11-25.
- Free tier: Google may use submitted content — only synthetic documents until a paid provider is chosen (before launch).
- Real malware scanner (ClamAV adapter) before the first deploy (D9).
- Copy extracted values into the profile (education records, test scores) after the student confirms — not built;
  today the reading is shown and confirmed only.
- Name check passport ↔ transcripts (prototype row "Name matches passport") — later.

## T5 — Country/University/Program schema + admin CRUD ✅ (2026-11-25)
Decisions: **D7 → Germany + Netherlands only.** `sources` table pulled forward from T6 (ADR-015). No catalog data
seeded: facts enter only through the admin tool with a source an admin checked (research tasks below).

- **Schema/migration:** `0005_t05_catalog` — `sources` (unique https URL, type by priority, confidence, status,
  `last_verified_at`, `next_verification_due` > verified, indexed) and the catalog: `countries` (seeded DE, NL),
  `application_portals` 🔗, `universities`, `programs` 🔗, `requirements` 🔗, `language_requirements` 🔗, `deadlines` 🔗.
  Every fact cites a source `on delete restrict`; money in integer minor units; nothing deleted (status / `retired_at`).
- **API (platform_admin, `/api/v1/admin/*`):** sources CRUD (+ `?stale=true`), countries, portals, universities,
  programs with nested requirements / English requirements / deadlines (add, edit, retire). Every fact embeds
  `source { url, lastVerifiedAt, nextVerificationDue, confidence, isStale, hasConflict }`. A retired or unknown source
  can't be cited (`400 sourceId`). Cursor pagination `{ data, nextCursor }`. Every write audited.
- **Modules:** `VerificationModule` owns `sources` (exports `SourcesService` only); `CatalogModule` cites through it.
- **UI (`/admin`, 404 for non-admins):** overview with stale-source count; Sources (add, re-verify/edit, stale filter);
  Portals; Universities (country filter, edit, programs); Programs (country/status filters, new, detail). Program
  detail shows a `SourceBadge` on the program and on every requirement, English minimum and deadline (stale warning;
  exact conflict wording ready for T6), with add / edit / retire forms.
- **Tests:** shared 22 · backend unit 48 · backend e2e 60 · frontend 23 — all green; typecheck, lint, `next build`
  pass. New e2e: admin-only, D7 countries, source validation + duplicate link, sourced facts with freshness, stale
  source → `isStale`, uncitable sources, input bands/time zones/tuition, retire not delete, cursor paging, portals,
  audit, no score-like fields.
- **Try it:** make yourself admin — `ADMIN_EMAIL=… ADMIN_NAME="…" ADMIN_PASSWORD='…' pnpm run admin:create`
  (or promote an existing account with just `ADMIN_EMAIL`), sign in, open `/admin`.

**Follow-ups**
- Research tasks (PDF §20) gate real data: first DE/NL master's programs from official pages, entered via `/admin`.
- ~~T6: verification_logs, fact_conflicts, scheduled re-verification, admin queue~~ — done 2026-11-25.
- T7: student read endpoints (`/programs`, active only) and the typed requirement `rule` (D8).
- Per-fact-kind re-verification intervals (today: admin picks a date, default 30 days).

## T6 — Source/VerificationLog schema ✅ (2026-11-25)
No blocking decisions. Builds on the `sources` table from T5 (ADR-015); design in ADR-016.

- **Schema/migration:** `0006_t06_verification` — `verification_logs` (append-only, enforced by a trigger),
  `fact_conflicts` (two sources, both values, open/resolved with a required note; partial index on open conflicts),
  `sources.last_checked_at` / `check_failures`.
- **History:** every source and fact change (created, updated, retired, verified, conflict flagged/resolved, automatic
  checks) writes a log row in the same transaction as the change and its audit row; updates keep the previous value.
- **Conflicts:** `POST /admin/conflicts` flags; the fact gets `source.hasConflict: true` and the UI shows
  “Conflicting information found — flagged for verification”; `POST /admin/conflicts/:id/resolve` needs a note.
  The fact's value is never chosen or changed by either action.
- **Re-verification job:** worker cron every 6 h → `source.reverify` per due source. Robots.txt respected; visible-text
  SHA-256; baseline → unchanged (dates forward) → changed (`change_detected`, programs `needs_reverification`, facts
  untouched); transient errors retried; 3 failures or robots block → `unreachable`.
- **Admin:** `POST /admin/sources/:id/verify` (manual re-check), `GET /admin/sources/:id/logs`,
  `GET /admin/verification-queue`. UI: `/admin/queue` (conflicts, changed, unreachable, due — with “mark re-verified”
  and resolve forms), source page with re-verify form and history, “flag a conflict” on the program and every fact.
- **Tests:** shared 24 · backend unit 50 · backend e2e 66 · frontend 25 = 165, all green; typecheck, lint,
  `next build` pass. Product-rule regressions: conflict flagged → `hasConflict`, value unchanged, resolve needs a note;
  changed page never mutates a fact; stale/changed source → `isStale`; log can't be updated or deleted.

**Follow-ups**
- Programs flagged `needs_reverification` go back to `active` by hand after the admin re-checks (no auto-revert).
- Per-section content selectors to cut false “page changed” alarms, if they become noisy.
- AI-drafted research items in the queue (University Research Agent) — later, after T7/T8.

## T7 — Matching v1 (Germany + Netherlands) ✅ (2026-11-26)
Decision D8 → ADR-017: deterministic matching; the LLM never decides a verdict.

- **Schema/migration:** `0007_t07_matching` — `requirements.rule` jsonb (typed predicate: `degree_level`, `subject`,
  `min_grade` {cgpa|percentage, scale}, `min_duration`), `shortlisted_programs` (profile × program, unique).
- **Matcher (pure, `modules/matching/matcher.ts`):** every requirement → `meets | does_not_meet | uncertain` + reason +
  the requirement's source. No rule → uncertain, quoting the source text. Grades on another scale → uncertain (never
  converted, ADR-008). English: same test only; different TOEFL scales → uncertain; waivers → uncertain. A conflicting
  source → uncertain with the conflict wording; stale source → note. Buckets: highly / potentially / not yet compatible.
  No score anywhere.
- **API:** `GET /matches`, `GET /matches/:programId`, `PUT|DELETE /matches/:programId/shortlist`. Computed on read.
- **UI:** `/matches` (grouped by bucket, counts, next deadline, shortlist), `/matches/[id]` (every check with reason and
  source). Admin requirement form has an optional "automatic check" block.
- **Tests:** matcher unit 5, matching e2e 4 (incl. no numeric probability in payload, conflict → uncertain).

## T8 — Roadmap v1 + attestation rules engine ✅ (2026-11-26)
- **Schema/migration:** `0008_t08_t10_roadmap_billing` — `attestation_steps` (sourced), `attestation_rules`
  (conditions jsonb, sequence, depends_on_step_ids, active_from/active_to), `roadmaps`, `roadmap_tasks`;
  `fact_entity_type` gains `attestation_step`.
- **Engine (pure, `modules/roadmap/engine.ts`):** `resolveChecklist` evaluates active rules against the student's facts
  (education levels, awarding bodies, target degree, countries, portal types of shortlisted programs) — no authority or
  board in code. `generatePlan` works back from the earliest shortlisted deadline: English test, attestation steps
  (processing estimates), documents, apply. Tasks past their deadline window are `atRisk`.
- **API:** `GET /roadmap`, `POST /roadmap` (402 without assessment, 422 with empty shortlist), admin
  `GET|POST|PUT /admin/attestation-steps`, `GET|POST|PUT /admin/attestation-rules`. Rebuild keeps task progress by key.
- **UI:** `/roadmap` (summary, at-risk count, document checklist with why/documents/official link/estimate/source),
  `/admin/attestation` (steps + rules, retire with `activeTo`).
- **Data:** no HEC/IBCC/MOFA step is seeded — each must be researched and entered with a source (Phase 2 list).

## T9 — Task board ✅ (2026-11-26)
- `PATCH /roadmap/tasks/:id` (ownership checked). `/tasks` groups by week, status select, "after" dependencies,
  at-risk tag, source badge on fact-based tasks.

## T10 — One-time assessment payment ✅ (test mode) (2026-11-26)
D4 still open → ADR-019: a `PaymentProvider` port with a development provider only.

- **Schema:** `payments` (idempotency key unique per user, provider ref unique per provider, integer minor units),
  `entitlements` (unique user × product).
- **API:** `GET /billing/assessment`, `POST /billing/assessment/checkout` (`Idempotency-Key` required; same key → same
  payment; 409 if already owned), `POST /billing/assessment/test-payments/:id/complete` (dev provider only).
  Roadmap endpoints return `402 PAYMENT_REQUIRED` without the entitlement. Audit rows for checkout and paid.
- **UI:** `/assessment` (price, what's included, "Test mode — no real money moves"), `/assessment/test-checkout/[id]`.
- **Env:** `PAYMENT_PROVIDER=dev` (refused in production), `ASSESSMENT_PRICE_MINOR` (placeholder 500000 = Rs 5,000 —
  price not validated), `ASSESSMENT_CURRENCY=PKR`.
- **Tests (T7–T10 total):** shared 24 · backend unit 57 · backend e2e 73 · frontend 30 = **184**, all green;
  typecheck, lint, `next build` pass.

## First 10 development tickets (PDF §20)
| # | Ticket | Status | Blocking decisions | Notes |
|---|---|---|---|---|
| T1 | Auth + RBAC scaffold | ✅ | — | See above |
| T2 | Student profile schema + UI | ✅ | — | See above |
| T3 | Document upload + storage | ✅ | — | See above |
| T4 | Document Analysis Agent v1 (transcripts, IELTS, passport) | ✅ | — | See above |
| T5 | Country/University/Program schema + admin CRUD | ✅ | — | See above (`sources` table pulled forward) |
| T6 | Source/VerificationLog schema | ✅ | — | See above |
| T7 | Matching Agent v1 (Germany + Netherlands only) | ✅ | — | D8 decided: deterministic (ADR-017) |
| T8 | Roadmap Agent v1 | ✅ | — | Rules engine + checklist; no attestation data seeded |
| T9 | Task board UI | ✅ | — | See above |
| T10 | One-time-assessment payment flow | ✅ test mode | D4 payment provider (real provider + webhook = Phase 2) | See above |

## Open decisions
See `docs/ARCHITECTURE.md` §6 (open: D4, D5, D6, D9, D10).

## Research tasks (gate catalog seeding — PDF §20)
Started 2026-11-26 (TU Delft, UvA, Twente notes in `docs/PHASE_2_BACKLOG.md`). No HEC/IBCC/Uni-Assist fact from the PDF may be entered until verified against the official source.

## Deviations from the PDF / instructions
- Product name: **Wayfare** (confirmed — "Wayfair" in early notes was a spelling slip).
- Root folder is the existing `Documents/wayfare ai admisions/` (requested in chat).
- `/init` wasn't run; `.claude/CLAUDE.md` was written by hand with the same purpose.

## Changelog
- 2026-12-14 — Full browser click-through of T1–T10 with TEST data: every step works. Fix (product rule 2): a
  saved roadmap is now checked against today's facts on every read. A task whose deadline, step, shortlist or
  profile basis changed is marked `changedSincePlan`, the roadmap `isOutdated`, and a task shows the open
  conflict or stale page of the fact it relies on; nothing is rewritten until the student rebuilds. No
  migration. 6 new tests (193 total: shared 24, frontend 33, backend 62 unit + 74 e2e). New findings from the
  click-through are in `.claude/docs/REMAINING_WORK.md`.
- 2026-12-14 — First local run on the Windows laptop: new Postgres and MinIO containers (nothing copied from the
  Mac), 9 migrations applied, API, worker and web app start, protected pages redirect to `/sign-in`. Docker
  images pinned by digest. cross-spawn forced to 7.1.2 (`overrides`), so `pnpm audit` has no Critical or High.
  Still open: click-through of the student and admin flows in a browser.
- 2026-12-13 — Moved to the Windows office laptop and brought under the SoftMind security rules. Malware scan
  clean (Git Guard plus manual checks of every script, config and the lockfile). npm → **pnpm 12**: same package
  versions as the old npm lockfile, all versions pinned exactly, dependency build scripts blocked
  (`pnpm-workspace.yaml`). Helper scripts now run on Windows. New `pnpm run check:hidden-code`. Lines over 200
  characters wrapped. e2e capped at 2 workers (PGlite ran out of memory). Fix: sign-out now clears the
  `__Host-` session cookie in production (3 new tests, 187 total). Full code review: findings listed in
  `.claude/docs/REMAINING_WORK.md` under "code review findings".
- 2026-12-13 — Handoff package: `.claude/docs/` (HANDOFF, FEATURE_MAP, GOTCHAS, REMAINING_WORK), new skills `project-onboarding`, `local-setup`, `verified-data-entry`, workspace `.claude/` folders for frontend and backend (CLAUDE.md, settings, `frontend-feature` / `backend-feature` skills), READMEs for frontend, backend and shared; root CLAUDE.md and README updated.
- 2026-11-26 — T7 matching, T8 roadmap + attestation engine, T9 task board, T10 assessment payment (test mode). Phase 2 backlog written.
- 2026-11-23 — T4 Document Analysis Agent v1 (pg-boss worker, Gemini behind LlmClient, reading + review UI).
- 2026-11-25 — T6 verification: append-only verification_logs, fact conflicts (flag/resolve), automatic re-verification job, admin queue.
- 2026-11-25 — T5 catalog: sources + countries/portals/universities/programs/requirements/deadlines, admin CRUD under `/admin` (D7: DE + NL).
- 2026-11-25 — T4 verified live with Gemini (`gemini-3.5-flash`, free tier, SAMPLE file only): transcript read
  correctly (9/9 fields, high confidence); the same file declared as an English test report was flagged as the wrong
  type with low-confidence fields; student confirmation works. Fixes: Postgres/MinIO containers now
  `restart: unless-stopped`; API/worker log a plain "run pnpm run db:up" hint when Postgres is down; clearer
  wrong-type message; confirmed fields no longer repeat "Confirmed by the student".
- 2026-11-24 — Fix (found in T4 live test): profile actions sent the zod *output* (`division: null`…) and the API
  rejected it with 400, so no education record or English test could be saved from the UI. Actions now validate
  and send the input (`validateForApi`, regression tests in `profile.test.ts`). Profile and auth forms no longer
  clear what the student typed when the API returns errors (`keepValuesOnSubmit`). `llm:check` retries 5xx and
  prints Google's message. Synthetic test file: `docs/samples/SAMPLE-transcript.png`.
- 2026-11-17 — Step 0 cleanup: docs/skills synced with the code (schema status, `/health/ready`, port 5433, storage key, PGlite e2e), `ProfilesModule` exports only `ProfilesService` (ADR-012). Overview of the whole project: "Wayfare — Hum kahan khade hain" doc (https://claude.ai/artifact/G8JmMYTmXYFh9se6t6NAYX).
- 2026-11-17 — Local storage: `minio/minio` and `minio/mc` no longer exist on Docker Hub; switched to `cgr.dev/chainguard/minio`, bucket created by `scripts/create-bucket.mjs` (ADR-011).
- 2026-11-17 — T3 Document upload + storage.
- 2026-11-04 — T2 Student profile schema + UI.
- 2026-11-04 — T1 Auth + RBAC scaffold.
- 2026-11-03 — T0 project setup.

## 2026-12-15 — Review findings closed (Windows machine)

Second review pass after the move to the Windows machine; the 2026-12-13 findings that needed no new
decision are fixed. Checks: typecheck, lint, `next build`, shared 24 · backend unit 69 · backend e2e 77 ·
frontend 33 = **203 green** (run on a Linux copy of the repo; e2e in batches).

Wrong facts (product rules 2 and 3)
- Matcher: subject rule matches whole words one way; two minimums for the same English test are not
  alternatives (meets only if every one is met, otherwise `uncertain`); `intakeDeadlines` returns the other
  upcoming deadlines and the API exposes them as `otherDeadlines`.
- Programs in `needs_reverification` stay visible to students with `PROGRAM_RECHECK_NOTICE`; every verdict
  is `uncertain`.
- Roadmap engine: no 14-day default (a step without a processing time has no date), no invented document
  list or result times; planning buffers are labelled as Wayfare's own.
- Re-verification: the baseline check is queued when a source is saved or verified; the scan also takes
  sources without a baseline; a retried job reports the change again so programs are always flagged.
- Attestation rules: saved in one transaction with a verification log on the step.

Security and reliability
- Uploads are verified on a server-side copy (`<key>.verified`); malware scan at upload; hash re-checked
  before analysis. `ObjectStorage.copy` added.
- Page fetcher: redirects followed by hand with https + public-address checks per hop; streamed size cap.
- Timeouts: S3 client, Postgres pool, web → API fetch, upload XHR. Security headers on API and web.
- Documents can no longer stay in `processing`; `document.analyze` and `source.reverify` queues use the
  `exclusive` policy (not yet tried against a real Postgres).

Web
- Admin navigation only for admins; admins land on `/admin`; deadline sources on `/matches` and `/roadmap`;
  unique field ids; errors shown for shortlist and task saves; `app/error.tsx`; copy fixes.
- `admin:create` builds into `backend/dist-scripts`.

Not done, on purpose: every item marked **(S)** in `.claude/docs/REMAINING_WORK.md` (needs written security
criteria and a reviewer), TOEFL 1–6 scale, admin list paging, Playwright (new dependency), verified data,
payment provider, deploy, email.

## 2026-12-17 — Student journey UX, review follow-ups

Branches `feat/student-journey-ux` and `fix/upload-claim-recovery`, each reviewed by the security agent before
merging into `stage`. Checks (Linux copy): typecheck, lint, `next build` (fonts stubbed: no network), shared 24 ·
backend unit 77 · backend e2e 79 · frontend 39.

- Web: `features/journey` (pure `buildJourney`, `nextFrom`; 6 unit tests), new dashboard, `NextStep` bar on
  profile / documents / matches / assessment / roadmap / tasks, `NavLinks` with the active page, student
  `loading.tsx`, wider content column, verdict counts as status tags, admins on `/dashboard` go to `/admin`.
- Backend: stale upload claims (older than 2 minutes) can be taken over; sweeps use `updatedAt`; analysis rejects
  delete both keys (`storage-keys.ts`); page fetcher checks its deadline before each hop; `NODE_ENV=test` only
  under Vitest; start-up warning for dev-only providers.
- `start-demo.cmd` ran end to end on the Windows machine on 2026-12-15 (logs in `demo-logs/`): web on :3217,
  API and worker from compiled builds, ngrok link written to `demo-url.txt`.

## 2026-12-18 — Task board, profile steps, rejected-upload clean-up

Branches `feat/tasks-board-profile-steps` and `fix/rejected-upload-cleanup`, both passed by the security agent and
merged into `stage`. Checks (Linux copy): typecheck, lint, `next build` (fonts stubbed), shared 24 · backend unit 77 ·
backend e2e 81 · frontend 42.

- Web: `/tasks` is a board (`features/roadmap/task-views.ts`, 3 unit tests) with `?view=weeks`; task reasoning and
  source sit in a `<details>`; `/profile` is three numbered steps that fold to a summary; status tags don't wrap.
- Backend: `completeUpload` cleans a rejected row's objects on every call; the unconditional `reject()` is gone.
- The review harness seeds a third TEST student with a shortlist, the test assessment and a roadmap.

## 2026-12-20 — local DB port moved to 5434 (`chore/db-port-5434`)

- `docker-compose.yml` maps Postgres to host port **5434** (was 5433). On the new Windows laptop 5433 was held first by a
  Windows PostgreSQL 18 service and then by `wslrelay.exe` (WSL2 forwarding a Postgres inside WSL), whose `127.0.0.1`
  binding beats Docker's `0.0.0.0` one, so the API saw `Connection terminated unexpectedly` while the container was healthy.
- `backend/.env.example`, READMEs, HANDOFF, GOTCHAS (new row), DEVELOPMENT_GUIDELINES and the `local-setup` skill updated.
  Existing checkouts: change `DATABASE_URL` in `backend/.env` to `:5434`, then `pnpm run db:up` (recreates the port mapping).

## 2026-12-23 — Dark "glass" theme (`feat/dark-glass-theme`)

- The design system from `claude/ui-prototype-glass.html` (claude.ai Project) replaces the paper/teal/serif
  one: translucent surfaces over a soft gradient, Inter everywhere, 18px radii, light **and** dark (amber
  accent in dark, blue in light). The theme follows the system until the visitor picks one; the pick is kept
  per browser and applied before paint (`app/layout.tsx`), switched by `components/ui/theme-toggle.tsx`.
- `globals.css`: CSS variables per theme exposed through `@theme inline`, so every existing token class
  follows the theme; new tokens `ink-soft`, `teal-tint`, `on-teal`, `surface`, `surface-strong`,
  `line-strong`, `status-uncertain-*`; `glass` / `glass-strong` utilities; larger default radii.
- `components/layout/app-shell.tsx`: glass sidebar (desktop), top bar with user chip, theme switch and
  sign-out, pill navigation on phones, one content sheet. Used by the student and admin layouts; the admin
  shell still renders only for `platform_admin`. Auth layout and landing page restyled to match.
- Across 50 files: `bg-white` → `bg-surface-strong`, `text-white` → `text-on-teal`, `font-serif` →
  `font-display`, `hover:bg-paper-deep` → `hover:bg-teal-tint`; `Button` gains `ghost` and `size`,
  `StatusTag` gains `uncertain` and `plain`.
- Deviation from PDF §9, on Wahaj's instruction (2026-12-19): no serif headings and no paper/teal palette any more;
  Inter and the glass palette throughout. `.claude/CLAUDE.md` §8 and the `frontend-development` skill follow the code.
- Review (2026-12-26, read-only security agent): no security defect; the one "fix first" (admin layout rendered the
  page in both the Suspense fallback and the shell, so it remounted when the session resolved) is fixed — the page
  renders once and only the admin menu waits for the session. Noted for deploy: allow the theme-init script by hash.
- Checked: typecheck, lint, 42 frontend tests; every screen screenshotted on the review harness in light
  and dark at 1280 px and 390 px (production build, Playwright). Not yet looked at on the Windows machine.

## 2026-12-26 — Review lows closed (`fix/review-lows`)

- `discardAbandonedUploads` is bounded: 5-minute budget and 10 consecutive failures, then it logs what is left
  for the next run; a row whose delete failed is touched (`updated_at`) so it queues behind the others (review
  2026-12-26: otherwise a few permanently failing keys would block every run); `maintenance.cleanup` runs `failStuckAnalyses` and the session purge before the storage sweep.
- `POST /documents/:id/complete`: 30 per minute per user through `UserThrottlerGuard` (session user, falls back to
  the address when unauthenticated). The throttler configuration moved from `AuthModule` into the global
  `common/rate-limit/rate-limit.module.ts`, so any route can opt in.
- The visual-review harness is excluded from `test:e2e` unless `HARNESS=1`.
- Tests: backend unit 77 · e2e 84 (+3: per-user throttle, bounded sweep, poison rows do not block).

## 2026-12-26 — CI workflow and PR template (`chore/ci-workflow`)

- `.github/workflows/ci.yml` on push / PR to `main` and `stage`: gitleaks (full history), typecheck + lint + unit +
  e2e (PGlite in-process, no services), `pnpm audit --audit-level high`, CodeQL. Actions pinned to commit SHAs with the
  tag as a comment; least-privilege `permissions`; concurrency cancels superseded runs.
- `.github/pull_request_template.md`: what / why / how tested / migration notes + the `code-review` checklist.
- Not yet run anywhere: it runs on the first push. CodeQL on a private repo needs GitHub Advanced Security.
## 2026-12-26 — TOEFL iBT 1–6 scale (`feat/toefl-ibt-scale`)

- Verified on ets.org (2026-12-26): from 21 January 2026 TOEFL iBT reports 1–6 in half points (overall and sections);
  earlier tests stay 0–120 / 0–30. `shared/src/profile.ts`: `TOEFL_IBT_BAND_SCALE`, `TOEFL_IBT_BAND_SCALE_FROM`,
  `toeflScaleOf()`, `scoreBandFor(test, overall?, testDate?)`. Student scores validate against the scale their test
  date implies; admin language requirements against the scale the number is on. Nothing is converted (ADR-008); the
  matcher keeps "uncertain" for a score and a requirement on different scales, now through the shared helper.
- Review (2026-12-26): the matcher now takes a score's scale from its test date (`toeflScaleOfScore`, with "above 6 is
  0–120" for rows stored before this rule) and a requirement's from its number — the same rules validation uses — so
  a 0–120 total that happens to be ≤ 6 can never "meet" a 1–6 requirement. The document-analysis validator flags
  TOEFL scores against the band the report's own test date implies.
- Tests: shared 25 (+1), catalog contract (+2 assertions), matcher spec +2 assertions.
## 2026-12-26 — Admin paging and "re-checked → active" (`feat/admin-list-paging`)

- Programs, sources and universities lists page through the API's cursor (`?cursor=`, 100 rows a page) with
  "Next page →" and "← First page" links; filters stay in the URL and reset the cursor (`pager.tsx`).
- `POST /admin/programs/:id/reactivate { note }`: only from `needs_reverification` and only once every cited source is
  active and fresh again (409 names the blocking sources — review 2026-12-26); conditional status update; audit row
  `program.reactivated` (note + sources checked) and a `verified` verification-log entry with the note, filed under the
  source whose change flagged the program so its history shows flag and resolution together. The program page shows a notice with the form while the
  program is flagged (students meanwhile see every verdict as "uncertain", unchanged).
- Tests: verification e2e extended (refused while the source is unverified, note required, log + audit rows, 409 when
  not flagged, 403 student, 404 unknown). Frontend typecheck/lint green.

## 2026-12-27 — Free-tier demo deployment config (`chore/deploy-free-tier`)

- `DEMO_MODE=true`: a deployment that is openly a demo — the three production gates (test checkout, no
  malware scanner, fake LLM) become start-up warnings instead of refusals; `assertNotProduction` honours it;
  the web app shows a banner (`NEXT_PUBLIC_DEMO_BANNER=1`, `DemoBanner`). Anything but the literal `true`
  keeps the gates.
- `WORKER_IN_PROCESS=true`: `QueueModule` gives the API process the worker role and `main.ts` calls the new
  `startWorker()` (shared with `worker.ts`) after listen — one free-tier service runs API + jobs.
- `API_GATEWAY_SECRET` (≥32 chars): `gatewayGuard` answers 404 to any request without
  `x-wayfare-gateway: <secret>` except `/health*`; the Next.js BFF sends it (`lib/env`, `lib/api/client`), as
  does `demo:seed`. Constant-time compare.
- `DATABASE_SSL=require`, `DATABASE_POOL_MAX`, `QUEUE_POOL_MAX` for hosted poolers; `migrate.mjs` no longer
  requires `backend/.env` (host env is enough).
- `render.yaml` (Render blueprint: free web service, migrations in the start command, generated gateway
  secret, secrets `sync: false`), `docs/DEPLOYMENT.md` (Vercel + Render + Supabase/Neon + R2, one-time setup,
  pool sizing, what is still open).
- Verified by booting the exact Render configuration against a fresh Postgres 16 + pgvector in the review
  container: migrations, in-process worker schedules, health open, 404 without the header, `admin:create`
  and `demo:seed` through the gateway.
- Pre-deployment security round (two read-only agents: this branch, and the whole of `stage`), fix-first items
  applied on this branch: `API_GATEWAY_SECRET` **required** in production; student IP from the BFF's
  `x-wayfare-client-ip` only after the secret matched (`TRUST_PROXY_HOPS=0`, no spoofable hop counting);
  guard after the security headers, exemption exactly `/api/v1/health`; `migrate.mjs` advisory lock;
  `autoDeployTrigger: checksPass`; `demo:seed` needs its own `DEMO_PASSWORD` and https for a hosted API (the
  default is in the public repo); **`admin:create` no longer promotes an existing account silently**
  (`ADMIN_PROMOTE=1` resets the password and ends every session — sign-up is public and unverified); error
  logs go through `safeError()` (Drizzle's query errors carry the statement's parameters — emails, hashes,
  extracted fields — in `message`); **deleting a document deletes its readings** and the worker's final write
  is conditional on `processing AND deleted_at IS NULL` (a delete mid-run discards the reading); consent copy
  names Google Gemini and "sample documents only"; BFF requires https for a non-local API and
  `redirect: 'error'`; `DATABASE_URL` may not carry `sslmode=` when `DATABASE_SSL=require`; docker-compose
  ports bound to 127.0.0.1; pool sizes 3 + 2 with deploy overlap documented; Supabase Data API off.
  Tests: env spec (+3), `app.e2e-spec` gateway (+3: look-alike paths, headers on the 404, client IP taken
  only with the secret), analysis e2e (+1: mid-run delete race, readings removed with the document).
- QA round on the production build (Playwright, real Postgres, gateway on): new student sign-up → every
  student page; seeded student (ayesha) → dashboard, profile, documents, matches + detail, roadmap, tasks,
  assessment; lockout message after 11 wrong passwords (15 minutes); admin → all seven admin pages + program
  detail; phone 390 px (bilal); light and dark. Every page 200, no console errors, no 5xx.

## 2026-12-26 — Batched program loading (`perf/matches-batch-load`)

- `CatalogService.getPrograms(ids)` hydrates any number of programs with six queries (programs+university+country+
  portal, requirements, language requirements, deadlines, source refs, open conflicts) instead of six per program;
  `getProgram` and `activePrograms` (used by `GET /matches`, the shortlist and the roadmap) go through it. Order of
  `ids` kept, duplicates and unknown ids dropped. e2e asserts the query count via repository spies and that the
  batch equals the single loads.

## 2026-12-26 — Reading → profile (`feat/extraction-to-profile`)

- `@wayfare/shared` `extraction-apply.ts`: `proposeProfileChanges(fields, type, linked)` (pure) maps a reading onto the
  linked education record or test score — institution, awarding body, grading scheme, grade and scale, division,
  completion year/month; test, date, overall and section scores — offering only values that parse and differ, and
  listing the rest as skipped with a reason; `mergeEducationChanges` / `mergeTestScoreChanges` build a full input that
  the existing profile schemas validate (so a CGPA without its scale, or a percentage over 100, is refused as before).
  Values are copied as printed — no conversion (ADR-008). A score on a booked test makes it "taken".
- API: `GET /documents/:id/extraction/profile-changes` → `profileSuggestionsSchema`; `POST …/extraction/apply
  { sourceKeys }` → applies through `ProfilesService.update*` (ownership checked there), marks the applied fields
  `confirmedByStudent` (the tick is the confirmation), re-summarises `needsReview`, audits
  `document.extraction_applied` (field names only, never values). 409 when the document is not linked; 400 with
  `details[]` for keys with nothing to copy or a set the profile rejects.
- Groups (security review, fix-first): values that only mean something together are offered, ticked and applied as
  one — the grade (scheme + value + scale or division, shaped by the scheme the document states; no scheme read →
  grade not offered) and a date's year + month. `missingFromGroups` refuses a half-chosen group with a path per missing
  key; a division on a CGPA transcript, or a scale on a percentage, is skipped rather than silently normalised away,
  and `changeWasWritten` checks every chosen value survived the schema before anything is written, so `applied`,
  the confirmation flags and the audit row never claim more than was saved. A result on a booked/planned test is
  listed as a visible `status → taken` change. `parseLeadingNumber` accepts only a plain printed number ("3.21",
  "3.21 / 4.00", "87%"); "1e9", "3,21", "Grade 12: 85%" are skipped. Readings of documents that failed or were
  rejected since can no longer be reviewed or applied (`readingOrThrow`, shared with `PATCH …/extraction`).
- Web: `ProfileChangesForm` — one tick per group, current → proposed per value with the group's weakest confidence;
  clearly read or confirmed groups start ticked, low/medium ones unticked, everything unticked when the detected type
  differs; ticks survive a validation error (`keepValuesOnSubmit`); "Copy ticked values to my profile"; skipped values
  in a disclosure. Review harness seeds a read transcript for student3 so the card is visible.
- Known limits (documented, not fixed): the profile write and the extraction update are two statements, not one
  transaction — if the second fails the profile is changed and the audit row is missing (a retry then reports nothing to
  copy); a concurrent "read it again" or profile edit can be overwritten by the snapshot. Both are the student's own data.
- Tests: shared 5 (parsers incl. rejected forms, grouped proposals, half-group refusal, merged sets, booked→taken),
  backend e2e 4 (transcript flow with audit and other-student 404s, test report onto a booked test with a refused
  section, unlinked 409, failed/rejected 404).

## 2026-12-26 — Drag-and-drop upload (`feat/upload-dropzone`)

- `features/documents/components/upload-form.tsx`: the file input sits inside a dropzone (dashed, highlights while a
  file is over it, `data-dragging`); the native input is visually hidden but still labelled, focusable and used by the
  "Choose a file" button, so keyboard and screen-reader flows are unchanged. One file per drop — `pickDroppedFile`
  refuses multi-file drops and runs the same pre-check as the picker; the chosen name and size are shown. The dropped
  file is mirrored into the input via `DataTransfer` where supported; state carries it otherwise.

## 2026-12-26 — Sign-in lockout and per-user rate limit (`feat/auth-hardening`)

- Migration `0009_t11_sign_in_failures`: `sign_in_failures(email pk, failures, first_failed_at, last_failed_at, locked_until)`.
  `AuthService.signIn` **reserves** each attempt per normalized email in one atomic upsert *before* the password is
  checked — whether or not an account exists, so the response never says which. The 10th attempt within 15 minutes of
  the first, with no success in between, locks the email for 15 minutes (`LOCKOUT` in `auth.service.ts`); while locked the
  upsert's `setWhere` matches nothing and the request answers `429 RATE_LIMITED` + `Retry-After` without touching argon2,
  the right password included. So a parallel burst can verify at most 10 passwords per window (security review finding).
  The lock start is audited as `auth.locked` (`failures`, `lockedUntil`); a success deletes the row; the cleanup job purges
  rows idle for an hour (`purgeStaleSignInFailures`). The window and the expired lock both reset the count to 1.
- `UserRateLimitGuard` (global `APP_GUARD` between `SessionGuard` and `RolesGuard`, so forbidden requests count too):
  every authenticated request counts against `USER_RATE_LIMIT_PER_MINUTE` (default 300) for that user **across all
  routes** (key `user-budget:<throttler>:user:<id>`, not the library's per-handler key); unauthenticated requests are not
  counted (behind the BFF they share one address). A route-level `@Throttle` (document completion) keeps its own counter.
  `HttpExceptionFilter` sets `Retry-After` on any 429 `AppException` that carries a finite `retryAfterSeconds`; the web
  app's sign-in form shows the lock length (`rateLimitedMessage`).
- Tests: lock at the 10th failure, right password refused while locked, unknown emails lock identically, 30 parallel
  attempts → exactly 9×401 + 21×429 and one `auth.locked`, window counted from the first attempt and reset after an
  expired lock (service called with an injected clock), purge, success resets, per-user 429 across two routes, 403s
  counted, second user unaffected, public routes uncounted (`test/auth.e2e-spec.ts`).
- Accepted trade-offs (reviewed): anyone who knows a victim's email can keep it locked 15 min at a time; "no lock after 10
  attempts" tells an observer someone signed in between (sign-up's 409 already reveals existence — D6). Mitigation: the
  per-address sign-in throttle and the audit trail.

## 2026-12-26 — Demo seed and ngrok diagnostics (`chore/demo-seed`)

- `pnpm run demo:seed` (`backend/src/scripts/seed-demo.ts`): through the public API only — three TEST programs (two NL,
  one DE, each with a CGPA rule, an IELTS 6.5 minimum with writing 6, a deadline; one TEST HEC step + rule) and five
  fictional students: Ayesha (complete, IELTS 7, shortlist + paid test assessment + roadmap), Bilal (complete, CGPA 2.9,
  IELTS 6 → "not met yet" on writing), Hira (complete, IELTS booked), Usman (plans + one qualification, no documents),
  Sana (account only). Sample PDFs are generated (one line of SAMPLE text), uploaded through the presigned PUT and
  completed; the fake AI reading is requested for each bachelor's transcript. Refuses `NODE_ENV=production` and
  non-local API hosts; idempotent on re-run. Verified against the review harness (everything except the PUT, whose
  link is fake there); the PUT path mirrors the browser uploader.
- `start-demo.cmd` writes ngrok's own failure reason into `demo-url.txt`; the 26 Dec failure was an outdated agent
  (3.3.1 vs required 3.31) — `ngrok update` fixes it (GOTCHAS).
