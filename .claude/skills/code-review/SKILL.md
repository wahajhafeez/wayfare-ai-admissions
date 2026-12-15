---
name: code-review
description: Review checklist for Wayfare diffs and PRs — product rules, scope, security/PII, correctness, data/migrations, API contracts, tests, UI trust patterns and docs. Use before finishing any ticket, before a commit, or when asked to review code.
---

# Code review — Wayfare

Report findings ranked by severity: **Blocker** (rule/security/data loss) → **Major** (bug,
missing test) → **Minor** (clarity, naming). Cite file:line. Suggest the concrete fix.

## 1. Product rules (any violation = Blocker)
- [ ] No guarantee language; no probability/score/percentage of admission, scholarship or visa.
- [ ] Every new/changed fact-bearing record has `source_id`; API exposes source + `isStale` + `hasConflict`.
- [ ] Conflicts are flagged, never auto-resolved.
- [ ] No hardcoded HEC/IBCC/MOFA/embassy steps or fees in code — rules data only.
- [ ] LLM calls go through a narrow agent with zod output, validation, confidence flags.
- [ ] Change is inside MVP scope (PDF §14/§20) and not on the do-not-build list.

## 2. Security & privacy
- [ ] AuthN + RBAC guard on every non-public route; ownership enforced in the query.
- [ ] Input validated with zod at the boundary; no raw SQL string concatenation.
- [ ] Documents: private bucket, short presigned TTL, type/size checks; no PII in logs.
- [ ] No secrets in code or committed env; no new `NEXT_PUBLIC_` secret.
- [ ] Document text treated as untrusted in prompts.

## 3. Correctness
- [ ] Edge cases: missing data, GPA scales (4.0 vs percentage vs division), time zones, empty lists.
- [ ] Errors use the envelope with a stable `code`; no swallowed errors.
- [ ] Jobs idempotent; long work not done inline in HTTP.

## 4. Data
- [ ] Migration forward-only, reversible plan for destructive changes, indexes on FKs/filters.
- [ ] Multi-row writes in a transaction; verification/audit logs written.

## 5. Contracts & structure
- [ ] Shared schemas updated first; frontend parses responses, no casts.
- [ ] Logic in the right layer (no business logic in Next.js or controllers).
- [ ] No unnecessary dependency, abstraction, file or folder.

## 6. Tests
- [ ] Unit + e2e per the `testing` skill; product-rule regressions where relevant; all green.

## 7. UI
- [ ] Source badge / confidence / stale / conflict states rendered; rust only for real urgency.
- [ ] Loading, empty, error states; accessible; works at 360px.

## 8. Docs
- [ ] `IMPLEMENTATION_PROGRESS.md` updated; schema/API/architecture docs updated if affected.
