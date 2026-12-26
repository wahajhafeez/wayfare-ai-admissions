# Wayfare — Feature map (route → API → module → tables)

Every user-facing feature, where its code lives, and what it touches. All API paths are under
`/api/v1`. Roles: `student`, `platform_admin` (also defined but unused so far: `counselor`, `org_admin`).
Request/response schemas live in `shared/src/*.ts` (`@wayfare/shared`); details in `docs/API_DOCUMENTATION.md`.

## Student journey

| Web route (`frontend/src/app/…`) | API | Backend | Tables | Ticket |
|---|---|---|---|---|
| `/sign-up`, `/sign-in` — `(auth)/` | `POST /auth/sign-up`, `POST /auth/sign-in`, `POST /auth/sign-out`, `GET /auth/me` | `modules/auth` | `users`, `sessions`, `audit_logs` | T1 |
| `/dashboard` — `(student)/dashboard` | `GET /auth/me`, `GET /profiles/me` | auth, profiles | — | T1/T2 |
| `/profile` — `(student)/profile` | `GET|PUT /profiles/me`, `POST|PUT|DELETE /profiles/me/education-records[/:id]`, `POST|PUT|DELETE /profiles/me/test-scores[/:id]` | `modules/profiles` (`completeness.ts` pure) | `profiles`, `education_records`, `test_scores` | T2 |
| `/documents`, `/documents/[id]`, `/documents/[id]/download` | `POST /documents` (presigned PUT), `POST /documents/:id/complete`, `GET /documents[/:id]`, `GET /documents/:id/download-url`, `DELETE /documents/:id`, `POST /documents/:id/analyze`, `GET|PATCH /documents/:id/extraction`, `GET /documents/:id/extraction/profile-changes`, `POST /documents/:id/extraction/apply` | `modules/documents`, `src/storage`, `src/ai/agents/document-analysis`, job `document.analyze` | `documents`, `document_extractions` | T3/T4 |
| `/matches`, `/matches/[id]` | `GET /matches`, `GET /matches/:programId`, `PUT|DELETE /matches/:programId/shortlist` | `modules/matching` (`matcher.ts` pure) | reads catalog + profile; `shortlisted_programs` | T7 |
| `/assessment`, `/assessment/test-checkout/[id]` | `GET /billing/assessment`, `POST /billing/assessment/checkout` (Idempotency-Key), `POST /billing/assessment/test-payments/:id/complete` | `modules/billing` (`payment-provider.ts` port) | `payments`, `entitlements` | T10 |
| `/roadmap` | `GET /roadmap`, `POST /roadmap` (402 without assessment, 422 empty shortlist) | `modules/roadmap` (`engine.ts` pure) | `roadmaps`, `roadmap_tasks`; reads `attestation_*` | T8 |
| `/tasks` | `PATCH /roadmap/tasks/:id` | `modules/roadmap` | `roadmap_tasks` | T9 |

## Admin (`platform_admin`; web pages 404 for everyone else)

| Web route (`(admin)/admin/…`) | API (`/admin/…`) | Backend | Tables | Ticket |
|---|---|---|---|---|
| `/admin` | — | — | — | T1 |
| `/admin/sources`, `/admin/sources/[id]` | `GET|POST /admin/sources`, `GET|PUT /admin/sources/:id`, `POST /admin/sources/:id/verify`, `GET /admin/sources/:id/logs` | `modules/verification` | `sources`, `verification_logs` | T5/T6 |
| `/admin/portals` | `GET /admin/countries`, `GET|POST /admin/application-portals`, `PUT /admin/application-portals/:id` | `modules/catalog` | `countries` (DE, NL seeded), `application_portals` | T5 |
| `/admin/universities`, `/admin/universities/[id]` | `GET|POST /admin/universities`, `GET|PUT /admin/universities/:id` | `modules/catalog` | `universities` | T5 |
| `/admin/programs`, `/new`, `/[id]` | `GET|POST /admin/programs`, `GET|PUT /admin/programs/:id`, `POST /admin/programs/:id/reactivate`, `POST|PUT|DELETE /admin/programs/:id/{requirements,language-requirements,deadlines}[/:factId]` (DELETE = retire) | `modules/catalog` | `programs`, `requirements` (+ `rule` jsonb), `language_requirements`, `deadlines` | T5/T7 |
| `/admin/queue` | `GET /admin/verification-queue`, `POST /admin/conflicts`, `GET /admin/conflicts`, `POST /admin/conflicts/:id/resolve` | catalog + verification | `fact_conflicts` | T6 |
| `/admin/attestation` | `GET|POST /admin/attestation-steps`, `PUT …/:id`, `GET|POST /admin/attestation-rules`, `PUT …/:id` | `modules/roadmap/attestation.service.ts` | `attestation_steps`, `attestation_rules` | T8 |

## Background worker (`backend/src/worker.ts`, pg-boss in schema `pgboss`)

| Job | Trigger | What it does |
|---|---|---|
| `document.analyze` | `POST /documents/:id/analyze` | Reads the document with the LLM, validates with zod, low confidence flagged; student confirms |
| `source.reverify-scan` | cron `17 */6 * * *` | Enqueues `source.reverify` for each due source |
| `source.reverify` | from the scan or `POST /admin/sources/:id/verify` | Fetches page (robots.txt respected), hashes visible text; unchanged → dates forward; changed → `change_detected` + programs `needs_reverification` (facts untouched); repeated failure → `unreachable` |
| `maintenance.cleanup` | cron every 15 min | Housekeeping (stuck analyses, expired sessions, stale sign-in failure counters, abandoned uploads) |

## Health

`GET /health` (liveness) · `GET /health/ready` (database reachable; 503 otherwise).

## Migrations (`backend/src/database/migrations`, forward-only)

`0000_enable_pgvector` · `0001_t01_auth` · `0002_t02_profile` · `0003_t03_documents` ·
`0004_t04_document_analysis` · `0005_t05_catalog` (seeds countries DE, NL) · `0006_t06_verification`
(append-only trigger on `verification_logs`) · `0007_t07_matching` · `0008_t08_t10_roadmap_billing`.

## Pure domain functions (unit-test these first)

| Function | File |
|---|---|
| Profile completeness | `backend/src/modules/profiles/completeness.ts` |
| Matching (`evaluateProgram`, `bucketFor`, `checkRule`, `checkEnglish`, …) | `backend/src/modules/matching/matcher.ts` |
| Attestation checklist + plan (`resolveChecklist`, `generatePlan`) | `backend/src/modules/roadmap/engine.ts` |
| Page fetch helpers (`visibleText`, `hashContent`, robots) | `backend/src/modules/verification/page-fetcher.ts` |
| Document-analysis output validation | `backend/src/ai/agents/document-analysis/document-analysis.validate.ts` |
| Form → API input shaping | `frontend/src/features/*/form-data.ts` |
