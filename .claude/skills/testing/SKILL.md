---
name: testing
description: Wayfare testing strategy with Vitest — what to test per layer (shared, NestJS unit + e2e, Next.js), product-rule regression tests, fixtures for AI agents, and the commands to run. Use when writing, fixing or reviewing tests.
---

# Testing — Wayfare

Runner: **Vitest** in all workspaces (Vitest/Vite/TypeScript are hoisted to the root package).

| Workspace | Unit | Integration / e2e |
|---|---|---|
| `shared` | `src/**/*.test.ts` — schema accept/reject | — |
| `backend` | `src/**/*.spec.ts` — services, pure domain logic, agents (fake LLM) | `test/**/*.e2e-spec.ts` — real `AppModule` + supertest on PGlite (in-process Postgres 17 + pgvector, real migrations) |
| `frontend` | `src/**/*.test.ts(x)` — helpers, non-trivial components | Playwright (added when the first full flow exists) |

## Commands
```bash
pnpm test                         # all workspaces
pnpm --filter @wayfare/backend run test          # backend unit
pnpm run test:e2e      # backend e2e (PGlite — no Docker needed)
pnpm --filter @wayfare/backend run test:cov
```

## Per-ticket minimum
- Domain logic: unit tests incl. edge cases (missing data, boundary values, wrong scale).
- Each new endpoint: e2e for 200/201, 401 unauthenticated, 403/404 wrong role/owner, 400 invalid body.
- UI: test components with logic (status mapping, completeness display); skip trivial markup.

## Product-rule regression tests (keep forever)
- No numeric probability/score field in any match payload (schema test + e2e snapshot of keys).
- Stale source → `isStale: true`; open conflict → `hasConflict: true`.
- Low-confidence extraction → `needs_review: true` and surfaced in API.
- Attestation checklist output changes when rule **data** changes.
- Fact write without `source_id` fails at the DB level.

## Database in tests
- e2e boots `createTestApp()` (`test/helpers/test-app.ts`): a fresh PGlite database per suite with the
  real migrations applied, and `FakeObjectStorage` for files (ADR-007). Never run tests against dev data.
- Before first deploy, add a CI job that runs e2e against real Postgres in Docker (driver differs from PGlite).
- Factories (`test/factories/*.ts`) build valid rows; avoid giant shared fixtures.

## AI agents
- `FakeLlmClient` with recorded fixtures; assert parsing, validation downgrades and flags.
- No live LLM, network or S3 in CI — the in-memory `FakeObjectStorage` behind the storage port.

## Style
- Arrange-act-assert, one behaviour per test, descriptive names (`it('flags low-confidence graduation date')`).
- Test behaviour through public interfaces; don't assert on private internals.
- A bug fix starts with a failing test that reproduces it.
