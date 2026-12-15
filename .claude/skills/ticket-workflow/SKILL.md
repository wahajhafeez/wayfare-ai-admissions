---
name: ticket-workflow
description: The per-ticket delivery loop for Wayfare's "First 10 development tickets" — scope check, schema/migration, API, UI, tests, docs update, review, and naming the next ticket. Use when starting, continuing or finishing a development ticket.
---

# Ticket workflow — Wayfare

Tickets come from PDF §20 "First 10 development tickets", tracked in
`docs/IMPLEMENTATION_PROGRESS.md`.

> **Status (2026-12-13): all ten are built** (T10 in test mode). New work comes from
> `.claude/docs/REMAINING_WORK.md` / `docs/PHASE_2_BACKLOG.md`, P0 first. Treat each backlog item as a
> ticket and use the same Start → Build → Finish loop below (branch `feat/P2-short-name`).

1. Auth + RBAC scaffold
2. Student profile schema + UI
3. Document upload + storage
4. Document Analysis Agent v1 (transcripts, IELTS, passport)
5. Country/University/Program schema + admin CRUD
6. Source/VerificationLog schema
7. Matching Agent v1 (Germany + Netherlands only)
8. Roadmap Agent v1
9. Task board UI
10. One-time-assessment payment flow

> History: `sources` was pulled into T5 (ADR-015); D8 decided deterministic matching in T7 (ADR-017);
> T10 shipped behind a payment port with a test provider because D4 is open (ADR-019).

## Start
1. Re-read the ticket's PDF context and `docs/IMPLEMENTATION_PROGRESS.md`.
2. Scope check against MVP and the do-not-build list.
3. List open decisions that block this item (D4 payment provider, D5 hosting, D6 email, D9 scanner,
   D10 storage — `docs/ARCHITECTURE.md` §6). Ask the user; don't decide silently.
4. Create branch `feat/TNN-short-name`. Mark the ticket "In progress".

## Build (deliver in this order)
1. **Schema / migration** — Drizzle schema + migration + `DATABASE_SCHEMA.md`.
2. **API** — shared contracts, module, endpoints + `API_DOCUMENTATION.md`.
3. **UI** — routes/components with all trust states.
4. **Tests** — unit + e2e + product-rule regressions.

## Finish
1. `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run test:e2e`.
2. Run the `code-review` checklist on the diff.
3. Update `IMPLEMENTATION_PROGRESS.md` (status, what shipped, deviations, follow-ups, decisions) and tick the
   item in `docs/PHASE_2_BACKLOG.md` + `.claude/docs/REMAINING_WORK.md`.
4. Summarize for the user: what shipped, how to try it, what's pending, and **name the next item**.
5. Commit only if the user asks.
