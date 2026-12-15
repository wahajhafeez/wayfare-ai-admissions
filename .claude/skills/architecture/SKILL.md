---
name: architecture
description: Wayfare system design rules — module boundaries, where code lives (Next.js vs NestJS vs shared), adding libraries, and recording decisions. Use when adding a domain module, choosing a dependency, designing a cross-cutting concern, or anything that changes docs/ARCHITECTURE.md.
---

# Architecture — Wayfare

Read `docs/ARCHITECTURE.md` first. This skill is the checklist for applying it.

## Where does this code go?

| It is… | It goes in |
|---|---|
| A type/schema both apps need (request/response, enums, verdicts) | `shared/src/` (zod, no framework imports) |
| Business rule, DB access, auth decision, LLM call, file storage | `backend/src/modules/<domain>/` or `backend/src/ai/` |
| Long-running or scheduled work | `backend/src/jobs/` handler, run by `worker.ts` |
| Rendering, forms, navigation, UI state | `frontend/src/features/<domain>/` + `app/` routes |
| A call from the web to the API | `frontend/src/lib/api/` (server-only client) |

If logic is needed in both apps, it's either a **contract** (shared) or a **backend rule** exposed by
an endpoint. Never duplicate a rule in the frontend "for speed".

## Domain modules (backend)

`auth`, `users`, `profiles` (incl. education records, test scores), `documents`, `catalog`
(countries, universities, programs, requirements, portals, scholarships, deadlines),
`verification` (sources, verification logs, conflicts, audit), `attestation` (rules engine),
`matching`, `roadmap`, `tasks`, `billing`, `admin`. Consultant `organizations` is post-MVP
(schema-ready only when ticketed).

Rules:
- A module owns its tables. Others call its exported service — never its repository.
  Only exception: a read-only projection that would otherwise create a module cycle, recorded as an
  ADR (today: completeness reading `documents`, ADR-012).
- Dependency direction: `matching`, `roadmap`, `attestation` **read** `catalog`/`profiles`;
  `catalog` never depends on student modules.
- Cross-module events (e.g. "document extracted" → recompute completeness) go through a queue job
  or an explicit service call — no hidden global event bus for MVP.

## Adding a dependency

Before `pnpm install`, answer in the PR: what problem, why not the platform/existing dep, maintenance
status, bundle/runtime cost, licence. Prefer: zod, drizzle, pg-boss, @aws-sdk v3 modular clients.
Avoid: Redis (until pg-boss is a measured bottleneck), separate vector DBs, heavy UI kits that fight
the design tokens, LangChain-style frameworks (agents stay hand-rolled and narrow).

## Recording a decision

Add an entry under "Decision log" in `docs/ARCHITECTURE.md`:
`### ADR-NNN — Title (YYYY-MM-DD)` → Context · Decision · Alternatives · Consequences.
Mark anything not yet decided under "Open decisions" — don't decide silently in code.

## Scope guard

Before designing, check `docs/PROJECT_OVERVIEW.md` §Scope. On the **do-not-build** list
(automated application submission, automated visa processing, probability scores, native apps
before web is validated, full CRM, social/community, ranking engine, automated attestation,
payments beyond subscription billing) → remind the user before helping.
