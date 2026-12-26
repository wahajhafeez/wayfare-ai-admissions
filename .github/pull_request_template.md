## What

<!-- One or two sentences. Link the ticket / REMAINING_WORK item. -->

## Why

## How it was tested

<!-- Commands run (typecheck, lint, test, test:e2e), manual steps, screenshots for UI (desktop + phone, light + dark). -->

## Migration notes

<!-- "None", or the migration file and whether it is destructive / needs a backfill. -->

## Checklist (skill `code-review`)

Product rules
- [ ] No guarantee language; no probability, score or percentage of admission, scholarship or visa.
- [ ] Every new or changed fact-bearing record has a `source_id`; the API exposes `source`, `isStale`, `hasConflict`.
- [ ] Conflicts are flagged, never resolved automatically.
- [ ] No hardcoded HEC / IBCC / MOFA / embassy steps or fees — rules data only.
- [ ] LLM calls go through a narrow agent with zod output, a validation step and confidence flags.
- [ ] Inside MVP scope (PDF §14 / §20); nothing from the do-not-build list.

Security and PII
- [ ] AuthN + RBAC on every non-public route; ownership enforced in the query; `requireRole` in server actions.
- [ ] Input validated with zod at the boundary; no raw SQL string concatenation.
- [ ] Documents: private bucket, short presigned TTL, type / size / magic-byte checks; no PII or document text in logs.
- [ ] No secrets in code or committed env files; no new `NEXT_PUBLIC_` secret.
- [ ] Document text treated as untrusted in prompts.

Correctness and data
- [ ] Errors use the envelope with a stable `code`; no swallowed errors; jobs idempotent.
- [ ] Migration forward-only; indexes on FKs and filters; multi-row writes in a transaction; audit / verification logs written.
- [ ] Shared schemas updated first; the frontend parses responses, no casts.

Tests and docs
- [ ] Unit tests for domain logic, e2e for each new endpoint (happy path + auth/RBAC + validation).
- [ ] `docs/IMPLEMENTATION_PROGRESS.md` updated; `DATABASE_SCHEMA.md` / `API_DOCUMENTATION.md` / `FEATURE_MAP.md` where they changed; `REMAINING_WORK.md` ticked.
- [ ] Security review (separate reviewer) done for anything touching login, permissions, uploads or payments.
