---
name: fullstack-development
description: End-to-end workflow for a Wayfare feature that spans shared contracts, NestJS API, Postgres and the Next.js UI. Use when a change touches more than one workspace, e.g. a new endpoint plus the screen that uses it.
---

# Full-stack feature workflow — Wayfare

Order matters: contract → data → API → UI → tests → docs. Each step compiles before the next.

## 1. Contract (`shared/`)
- Define request/response zod schemas in `shared/src/<domain>/…` and export from `index.ts`.
- Infer TS types (`z.infer`). Fact-bearing payloads include the `source` block
  (`url, lastVerifiedAt, nextVerificationDue, confidence, isStale, hasConflict`).
- Verdict fields use `matchVerdictSchema` — never a number.
- `pnpm run build:shared` (or keep `pnpm run dev:shared` running).

## 2. Data (`backend/src/database/`)
- Schema change + migration (skill `database-design`). Update `docs/DATABASE_SCHEMA.md`.

## 3. API (`backend/src/modules/<domain>/`)
- Repository (queries) → service (rules, ownership) → controller (thin, zod pipe, guards).
- Add/update e2e test. Update `docs/API_DOCUMENTATION.md`.

## 4. UI (`frontend/src/`)
- Server component fetches via `lib/api` with the forwarded session cookie.
- Mutations: server action → API → `revalidatePath`/`updateTag` per Next 16 docs.
- Use design primitives (`StatusTag`, `RowCard`, `SourceBadge`, `ProgressBar`) — create them in
  `components/ui/` the first time they're needed.
- Every state: loading, empty, error, low-confidence/needs-review, stale source, conflict.

## 5. Verify
`pnpm run typecheck && pnpm run lint && pnpm test && pnpm run test:e2e`, then run both apps
and click through the flow.

## 6. Close
Update `docs/IMPLEMENTATION_PROGRESS.md`; run the `code-review` checklist; name the next ticket.

## Contract-drift guard
If the frontend needs a field the API doesn't return, change the **shared schema first**, then
both sides. Never cast API responses in the frontend — parse them with the shared schema at the
`lib/api` boundary.
