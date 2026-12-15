---
name: debugging
description: Systematic debugging procedure for Wayfare — get the exact error and file first, reproduce, isolate the layer (web, API, DB, queue, storage, LLM), fix with a regression test. Use when anything is broken, failing, slow or behaving unexpectedly.
---

# Debugging — Wayfare

## 0. Get facts before guessing
Ask for (or collect) the **exact error message, stack trace, file and line**, the command run,
and what changed recently. Don't propose fixes from a vague description.

## 1. Reproduce
Smallest reliable reproduction: a failing test, a `curl` against the API, or exact UI steps.

## 2. Isolate the layer
| Symptom | Check first |
|---|---|
| UI shows wrong/old data | Next 16 caching (`cacheComponents`), revalidation after mutation, cookie forwarding in `lib/api` |
| 401/403 unexpectedly | Session cookie domain/SameSite, guard order, role on user, CORS `credentials` + `WEB_ORIGIN` |
| 400 from API | zod error `details` in the error envelope; shared package rebuilt? (`pnpm run build:shared`) |
| Type errors across apps | Stale `shared/dist` → rebuild shared; restart TS server |
| `ERR_MODULE_NOT_FOUND` in backend | Missing `.js` extension on a relative ESM import |
| DB errors | Migration applied? `DATABASE_URL`? FK/enum mismatch; run the SQL by hand |
| Job never runs / runs twice | Worker running? pg-boss schema created? handler idempotent? `singletonKey`? |
| Upload fails | Presigned URL expiry, bucket CORS, content-type mismatch, MinIO up (`pnpm run db:up`) |
| Agent output wrong | Inspect stored validated output + prompt version; reproduce with a fixture in `FakeLlmClient` |
| A `package-lock.json` or `yarn.lock` appears | Someone ran npm/yarn — delete it, the repo is pnpm-only |

## 3. Hypothesis → experiment
One change at a time. Add targeted logging (with `requestId`), never log PII or document contents.

## 4. Fix properly
- Fix the root cause, not the symptom. Write the failing test first, then the fix.
- If the bug touched a product rule (sourcing, verdicts, confidence), add a regression test to the
  rule suite (skill `testing`).

## 5. Report
What broke, root cause, fix, test added, anything else at risk.
