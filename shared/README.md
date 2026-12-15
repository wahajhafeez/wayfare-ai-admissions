# Wayfare — Shared contracts (`@wayfare/shared`)

Zod schemas, enums and inferred types used by **both** the backend and the frontend, so request/response
shapes can't drift. Only dependency: `zod`.

| File | Contracts |
|---|---|
| `auth.ts` | sign-up/in, public user, roles |
| `profile.ts` | profile, education records (grades exactly as stated), English tests (`TEST_SCORE_RULES`), completeness |
| `documents.ts`, `extraction.ts` | uploads, document types, AI extraction fields + confidence |
| `catalog.ts` | sources, countries (DE, NL), portals, universities, programs, requirements + `requirementRuleSchema`, English requirements, deadlines |
| `verification.ts` | verification logs, conflicts, `FACT_ENTITY_TYPES`, `CONFLICT_MESSAGE` |
| `matching.ts` | match items/buckets (no score), `MATCH_DISCLAIMER` |
| `roadmap.ts` | attestation steps/rules/conditions, checklist, roadmap tasks, `ROADMAP_DISCLAIMER` |
| `billing.ts` | payments, assessment status, `formatMoney` (integer minor units) |
| `match-verdict.ts`, `confidence.ts`, `api-error.ts` | `meets | does_not_meet | uncertain`, confidence levels, error envelope + `ERROR_CODES` |

## Use
```bash
pnpm run build:shared      # from repo root — required after every change (apps import dist/)
pnpm run dev:shared        # watch mode while editing
pnpm --filter @wayfare/shared run test    # vitest (24 tests)
```
Rules: infer types from schemas (`z.infer`), don't duplicate them; error messages in schemas are user-facing
copy; no field may hold an admission/scholarship/visa probability.
