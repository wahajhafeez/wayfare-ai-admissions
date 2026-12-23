# Wayfare — Handoff (read this first)

Last updated: **2026-12-13** · Owner: Wahaj Hafeez · Phase 1 (Pakistan → Europe MVP)

This file is for the next developer **and** their Claude. Read it, then `.claude/CLAUDE.md`, then the
`CLAUDE.md` of the workspace you will touch (`frontend/.claude/CLAUDE.md` or `backend/.claude/CLAUDE.md`).

---

## 1. What Wayfare is (30 seconds)

An "AI Admissions OS" for Pakistani students applying to European universities (MVP: **Germany +
Netherlands**). A student signs up, fills a profile, uploads documents (an AI agent reads them and the
student confirms), sees **explainable** program matches (`meets / does not meet / uncertain` + reason +
source — never a % chance), shortlists programs, pays once for an assessment, and gets a **week-by-week
roadmap** with an **HEC / IBCC / MOFA attestation checklist** and a task board.

Admins (role `platform_admin`) maintain every fact (programs, requirements, deadlines, attestation
steps) by hand, each tied to an official **source** with verification dates. A worker re-checks source
pages every 6 hours and flags changes. Conflicts are flagged, never auto-resolved.

The product strategy PDF (`Wayfare-Product-Strategy.pdf`, in the claude.ai Project, condensed in
`docs/PROJECT_OVERVIEW.md`) is the source of truth for scope. **If it isn't in this repo, ask Wahaj for it.**

## 2. Status at handoff

All "First 10 development tickets" (PDF §20) are **built and tested**. Nothing is deployed.

| # | Ticket | Status | Where the code is |
|---|---|---|---|
| T0 | Monorepo setup, design tokens, docker-compose, `.claude/` | ✅ | root |
| T1 | Auth + RBAC (API-owned DB sessions, argon2id, roles) | ✅ | `backend/src/modules/auth`, `frontend/src/app/(auth)` |
| T2 | Student profile (education records, English tests, plans, completeness) | ✅ | `modules/profiles`, `app/(student)/profile` |
| T3 | Document upload (presigned PUT to private bucket, magic-byte checks) | ✅ | `modules/documents`, `src/storage`, `app/(student)/documents` |
| T4 | Document Analysis Agent v1 (Gemini behind `LlmClient`, pg-boss worker, student confirms) | ✅ verified live with a SAMPLE file | `src/ai`, `src/jobs`, `modules/documents/document-analysis.service.ts` |
| T5 | Catalog schema + admin CRUD (sources, countries, portals, universities, programs, requirements, deadlines) | ✅ | `modules/catalog`, `modules/verification`, `app/(admin)/admin/*` |
| T6 | Verification logs (append-only), conflicts, automatic re-verification job, admin queue | ✅ | `modules/verification`, `app/(admin)/admin/queue` |
| T7 | Matching v1 — deterministic, computed on read, shortlist | ✅ | `modules/matching`, `app/(student)/matches` |
| T8 | Roadmap v1 + attestation rules engine (rules are data) | ✅ | `modules/roadmap`, `app/(student)/roadmap`, `app/(admin)/admin/attestation` |
| T9 | Task board | ✅ | `app/(student)/tasks` |
| T10 | One-time assessment payment | ✅ **test mode only** (no real provider yet) | `modules/billing`, `app/(student)/assessment` |

Tests at handoff: shared 24 · backend unit 57 · backend e2e 73 · frontend 30 = **184 green**;
typecheck, lint and `next build` pass.

**Not done yet (the important part):**
1. **The database has no real facts.** No programs, requirements, deadlines or attestation steps are
   seeded — on purpose (product rule #2). Until an admin enters verified data, students see
   "No verified programs yet" and an empty attestation checklist. See skill `verified-data-entry`.
2. **No real payment provider** (decision D4 open). Checkout is an in-app TEST page.
3. **Not deployed** — hosting, production storage, malware scanner, paid LLM tier, email are open decisions.
4. **T5–T10 were never clicked through in a real browser** end to end (only automated tests).

Full prioritized list: **`docs/PHASE_2_BACKLOG.md`** (short version in `.claude/docs/REMAINING_WORK.md`).

## 3. Run it on a new machine

Requirements: **Node 22+**, **pnpm 12** (pinned in `package.json`; never npm or yarn), **Docker
Desktop running**. Everything runs from the **repo root** (pnpm workspace).

```bash
git guard scan       # the copy must be clean before anything runs
pnpm install --frozen-lockfile
pnpm run setup        # creates backend/.env + frontend/.env.local from the examples, starts Postgres+MinIO,
                     # builds @wayfare/shared, applies all migrations (0000–0008). Safe to re-run.
ADMIN_EMAIL=admin@example.com ADMIN_NAME="Admin" ADMIN_PASSWORD='…' pnpm run admin:create
                     # creates or promotes a platform_admin (use a separate email from your student account)
```

Every day — three terminals, all from the repo root:

```bash
pnpm run dev:api      # NestJS API → http://localhost:4000/api/v1/health
pnpm run dev:worker   # background jobs (document reading, source re-verification, cleanup)
pnpm run dev:web      # Next.js → http://localhost:3000
```

Something broken? `pnpm run doctor` and fix top to bottom. Full detail: skill `local-setup`, plus
`frontend/README.md` and `backend/README.md`.

| Service | Local address | Notes |
|---|---|---|
| Web | http://localhost:3000 | `frontend/.env.local` → `API_URL=http://localhost:4000/api/v1` |
| API | http://localhost:4000/api/v1 | `backend/.env` |
| Postgres 17 + pgvector | `localhost:5434` (user/pass/db `wayfare`) | 5434: 5432 clashes with a local Postgres, 5433 with WSL2's localhost relay on Windows |
| MinIO (S3) | API `:9000`, console http://localhost:9001 | user `wayfare` / `wayfare-dev-secret` (local only) |

AI reading: `LLM_PROVIDER=fake` works with no key (placeholder readings). For real reading set
`LLM_PROVIDER=gemini` + `LLM_API_KEY` in `backend/.env`, then `pnpm run llm:check`. The Gemini **free tier
may use submitted content — only use SAMPLE documents** (`docs/samples/SAMPLE-transcript.png`).

**Secrets:** `.env` files are NOT in the handoff zip. Create them with `pnpm run setup` and ask Wahaj for
any real keys. Never commit them; Claude is denied reading them in `.claude/settings.json`.

## 4. A 10-minute tour after it runs

1. Sign in as the admin → `/admin`. Add a **source** (official page URL), then a **university**, a
   **program**, its **requirements** (optionally with an automatic check), English requirement and a
   **deadline** — each citing the source.
2. `/admin/attestation`: add a step (e.g. HEC degree attestation) with its source, then a rule saying
   who it applies to.
3. Sign up as a student in another browser → `/profile` (education + English test + plans) →
   `/documents` (upload the SAMPLE transcript, read it, confirm) → `/matches` → shortlist →
   `/assessment` → test checkout → `/roadmap` → build → `/tasks`.
4. `/admin/queue` shows changed/unreachable/due sources and open conflicts.

Use only data you have verified on an official page — see skill `verified-data-entry`.

## 5. Where things are documented

| Need | File |
|---|---|
| Rules for Claude (product rules, stack, standards) | `.claude/CLAUDE.md` |
| Frontend / backend specifics | `frontend/.claude/CLAUDE.md`, `backend/.claude/CLAUDE.md` |
| How to run each part | `README.md`, `frontend/README.md`, `backend/README.md`, `shared/README.md` |
| Every route, endpoint, table and where its code lives | `.claude/docs/FEATURE_MAP.md` |
| Traps we already fell into | `.claude/docs/GOTCHAS.md` |
| What's left, by priority | `.claude/docs/REMAINING_WORK.md` → `docs/PHASE_2_BACKLOG.md` |
| Decisions with reasons (ADR-001…019) and open decisions D4–D10 | `docs/ARCHITECTURE.md` |
| Tables and migrations | `docs/DATABASE_SCHEMA.md` |
| Endpoints with schemas and status codes | `docs/API_DOCUMENTATION.md` |
| Ticket-by-ticket history, fixes, test counts | `docs/IMPLEMENTATION_PROGRESS.md` |
| Product scope and do-not-build list | `docs/PROJECT_OVERVIEW.md` |

## 6. Decisions already made (don't relitigate without Wahaj)

- **D1** Auth: sessions owned by the API (opaque bearer token, SHA-256 stored), web keeps it in an
  httpOnly cookie and forwards it server-side (ADR-006).
- **D2/D3** LLM: one provider behind `LlmClient`; Gemini for development; no separate OCR (ADR-013).
- **D7** MVP countries: Germany + Netherlands only. More countries = data, not code.
- **D8** Matching is deterministic; the LLM never decides a verdict (ADR-017).
- Next.js is a thin BFF with no business logic or DB access; NestJS owns everything (ADR-001).
- Postgres-only infra: pgvector, pg-boss queue, no Redis (ADR-002, ADR-014).
- Grades are stored exactly as stated, never converted (ADR-008).
- Attestation steps/rules are rows; retire a rule with `active_to`, never edit a process in place (ADR-018).
- Payments behind a `PaymentProvider` port; test provider refused in production (ADR-019).

Open: **D4** payment provider, **D5** hosting, **D6** email, **D9** malware scanner, **D10** storage
provider + region, and a paid LLM tier before real students upload.

## 7. Working agreements with Wahaj

- Replies to Wahaj in **Roman Urdu** (Latin letters), even if he writes in Hindi/Urdu script. Repo docs stay in English.
- He's a senior full-stack engineer — skip basics; production-quality TypeScript; explain trade-offs only where real.
- When something breaks, ask for the **exact error and file** before guessing.
- **Don't commit or push** unless he asks. He pushes code himself; don't install the Claude GitHub App.
- Never read or print `.env` contents or API keys. Never send real student documents to a free-tier LLM.
- Don't change business requirements silently; flag PDF conflicts.
