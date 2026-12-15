---
name: backend-development
description: NestJS 12 (ESM) conventions for the Wayfare API and worker — module layout, validation with zod, auth/RBAC guards, ownership checks, queue jobs, storage, logging and error handling. Use for any work in backend/.
---

# Backend development — Wayfare (`backend/`)

## Module layout
```text
src/modules/<domain>/
  <domain>.module.ts
  <domain>.controller.ts       # HTTP only: guards, zod pipe, map to service, map to response
  <domain>.service.ts          # rules, ownership checks, orchestration
  <domain>.repository.ts       # all Drizzle queries for this domain's tables
  <domain>.service.spec.ts     # unit tests (repository faked)
```
- ESM: relative imports end in `.js`.
- Modules as built: `audit`, `auth`, `profiles`, `documents`, `verification` (sources, logs, conflicts,
  page checks), `catalog`, `matching`, `roadmap` (attestation + roadmap + tasks), `billing`. Cross-cutting:
  `src/ai` (LlmClient + agents), `src/jobs` (pg-boss), `src/storage` (S3 + malware port), `src/health`.
- Pure domain logic lives in its own file (`matcher.ts`, `engine.ts`, `completeness.ts`) with a `.spec.ts`.
- Writes to fact-bearing data: change + `verification_logs` row + `audit_logs` row in **one transaction**;
  pass `tx` to every repository call inside it. Recipe: `backend/.claude/skills/backend-feature`.
- Generate with `pnpm exec nest g module modules/<domain>` etc., then delete what you don't use.

## Validation
- Request bodies/queries/params: a `ZodValidationPipe` (in `src/common/pipes/`) with schemas from
  `@wayfare/shared`. No class-validator.
- Env: `src/config/env.ts` zod schema, parsed once at boot; app refuses to start on invalid env.
- Queue payloads and LLM outputs: parsed with zod before use.

## Auth & RBAC
- Guard order: `SessionGuard` → `RolesGuard` (`@Roles('platform_admin')`) → ownership in service.
- Roles: `student`, `counselor`, `org_admin`, `platform_admin`. MVP implements `student` and
  `platform_admin`; the others exist in the enum for later.
- Ownership: services take the authenticated `actor` and scope every query
  (`where profile.user_id = actor.id`). Return 404 (not 403) for resources the actor can't see.

## Errors
- Throw Nest HTTP exceptions or domain errors mapped by a global filter to
  `{ error: { code, message, details?, requestId } }`. `code` is a stable SCREAMING_SNAKE string.
- Never leak stack traces, SQL or provider errors to clients.

## Jobs (pg-boss)
- Job names, zod payload schemas, retry settings and cron in `src/jobs/jobs.ts`; enqueue through the `JobQueue`
  port (`JOB_QUEUE`); each job maps to a domain service method in `src/jobs/job-handlers.ts` (ADR-014).
- Handlers are **idempotent** (safe to retry); use `singletonKey` for de-duplication.
- `worker.ts` boots the Nest app context without HTTP and registers handlers.
- Jobs for MVP: `document.analyze`, `source.reverify` (scheduled), `roadmap.generate`,
  `reminder.email` (should-have).

## Storage (documents)
- Storage sits behind the `ObjectStorage` port (`src/storage/`): S3 adapter for MinIO/AWS, in-memory fake in tests (ADR-010).
- Presigned PUT (10 min, content-type + content-length signed) issued after validating type/size; object key = `documents/<profileId>/<documentId>`, never derived from user input.
- On `POST /documents/:id/complete`: verify object exists, size matches, magic bytes are PDF/JPEG/PNG (detected type replaces the label), store sha256; otherwise delete + `rejected`. From T4: enqueue analysis.
- Presigned GET ≤ 5 min, always `attachment`. Bucket private, SSE-KMS in production.

## Verification & audit hooks
- Any write to a fact-bearing table goes through the `verification` service so it writes
  `verification_logs`. Privileged admin actions write `audit_logs`.

## Logging
- Structured JSON logs with `requestId`. Never log document contents, extracted PII, tokens,
  or full prompts. Log agent name, version, latency, token usage, confidence.

## Performance
- No N+1: batch with `inArray`. Paginate every list endpoint. HTTP handlers never await an LLM
  call that can exceed ~5s — enqueue and return 202 with a status resource.
