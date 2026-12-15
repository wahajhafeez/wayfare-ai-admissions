---
name: backend-feature
description: Step-by-step recipe for adding backend functionality to Wayfare the way existing modules do it — shared zod contract, Drizzle schema + generated migration, repository/service/controller, RBAC and ownership, audit + verification log in one transaction, queue jobs, unit and PGlite e2e tests, docs. Use when adding or changing an endpoint, table, module or job in backend/.
---

# Adding a backend feature — Wayfare

## 1. Contract first — `shared/src/<domain>.ts`
- Input schema (`thingInputSchema`) with user-facing error messages, output schema (`thingSchema`),
  enums as `as const` arrays + `z.enum`. Infer types (`z.infer`); export from `shared/src/index.ts`.
- Fact-bearing output embeds `source: sourceRefSchema`. Never a probability/score field.
- `pnpm run build:shared`; add a test in `shared/src/<domain>.test.ts` for refinements.

## 2. Schema + migration — `src/database/schema/<domain>.ts`
- UUID v7 PK (app-generated), `created_at`/`updated_at timestamptz`, `snake_case` columns, FKs declared
  **and indexed**; `on delete restrict` for facts, `cascade` for owned children.
- Fact-bearing table: `source_id uuid not null references sources(id) on delete restrict`.
- jsonb only with a zod schema (`.$type<…>()`). Export from `schema/index.ts`.
- `pnpm --filter @wayfare/backend run db:generate` → review the SQL in `src/database/migrations/` (rename to
  `00NN_tNN_<name>.sql` style is fine before it's applied anywhere), then `pnpm run db:migrate`.
  Never edit an applied migration; add a new one. Enum additions: `ALTER TYPE … ADD VALUE`.

## 3. Module — `src/modules/<domain>/`
```text
<domain>.module.ts      imports other modules for their *services* only; exports its service
<domain>.controller.ts  @Controller('<plural>') or ('admin') ; @Roles(...) ; ZodValidationPipe(schema)
<domain>.service.ts     ownership checks, orchestration, transactions, audit
<domain>.repository.ts  all Drizzle queries; methods accept an optional `tx: Tx`
<domain>.mapper.ts      row → shared output shape
<pure>.ts + .spec.ts    domain logic as pure functions
```
Register the module in `app.module.ts` (and `worker.module.ts` if jobs need it).

Write path for facts (copy `roadmap/attestation.service.ts` `saveStep` or `catalog.service.ts`):
```ts
await this.sources.assertCitable(input.sourceId);
const row = await this.repo.transaction(async (tx) => {
  const saved = await this.repo.insertThing(values(input), tx);           // every call gets `tx`
  await this.logs.record(
    { sourceId: saved.sourceId, entityType: 'thing', entityId: saved.id, action: 'created',
      previousValue: undefined, newValue: saved, actor: { type: 'user', userId: actor.userId } },
    tx,
  );
  await this.audit.record(
    { action: 'thing.created', actorUserId: actor.userId, entityType: 'thing', entityId: saved.id,
      ip: actor.meta.ip, requestId: actor.meta.requestId },
    tx,
  );
  return saved;
});
```
A new fact entity type also needs a value in the `fact_entity_type` enum (shared `FACT_ENTITY_TYPES` +
`ALTER TYPE … ADD VALUE` migration).

Errors: throw `AppException` (`src/common/http/app.exception.ts`) with a code from shared `ERROR_CODES`
(`NOT_FOUND`, `CONFLICT`, `PAYMENT_REQUIRED`, …) — the filter renders the envelope. Map unique-violations
with `isUniqueViolation` from `pg-errors.ts`. Someone else's resource → 404, not 403.

## 4. Jobs (only for slow work: LLM, page fetches, generation)
Add the name to `JOBS`, a payload schema to `jobPayloadSchemas`, retry settings to `JOB_QUEUE_SETTINGS`,
an optional cron to `JOB_SCHEDULES`, and the handler in `JobHandlers`. HTTP only enqueues (return 202 or
the queued state). Update `test/document-analysis.e2e-spec.ts` if the `JobHandlers` constructor changes.

## 5. Tests
- Unit: pure functions (`*.spec.ts` next to them), including product-rule cases.
- E2E (`test/<domain>.e2e-spec.ts`): `createTestApp()` + factories. For each endpoint: happy path,
  auth failure (401) / wrong role (403), validation failure (400), someone else's resource (404).
  Product-rule regressions where relevant: no numeric probability in payload, stale → `isStale`,
  conflict → `hasConflict`/uncertain, rules data change → output change without code change.
- `pnpm --filter @wayfare/backend run typecheck && pnpm --filter @wayfare/backend run lint && pnpm --filter @wayfare/backend run test && pnpm run test:e2e`.

## 6. Docs
`docs/API_DOCUMENTATION.md` (endpoint, schema names, status codes), `docs/DATABASE_SCHEMA.md` (tables,
migration), `docs/ARCHITECTURE.md` (an ADR if you made a real choice), `docs/IMPLEMENTATION_PROGRESS.md`,
`.claude/docs/FEATURE_MAP.md`.
