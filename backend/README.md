# Wayfare — Backend (`@wayfare/backend`)

NestJS 12 (ESM) **API** (`/api/v1`) and **background worker** for Wayfare. Owns auth/RBAC, all domain
logic, the matching and attestation engines, document storage, AI agents and jobs. PostgreSQL 17 +
pgvector (Drizzle), pg-boss queue, S3-compatible storage, Gemini behind an `LlmClient` port.

Part of the Wayfare monorepo — see the root `README.md` and `.claude/docs/HANDOFF.md` for the whole picture.

## What it needs to run

| Dependency | Local default | How |
|---|---|---|
| Node 22+, pnpm 12 | — | `node -v`, `pnpm -v` |
| PostgreSQL 17 + pgvector | Docker, `localhost:5434`, db/user/pass `wayfare` | `pnpm run db:up` (repo root) |
| S3 storage | MinIO in Docker, `localhost:9000` (console 9001), bucket `wayfare-documents` | `pnpm run db:up` creates the bucket |
| `@wayfare/shared` built | — | `pnpm run build:shared` |
| `backend/.env` | copied from `.env.example` | `pnpm run setup` (never overwrites) |
| LLM key (optional) | `LLM_PROVIDER=fake` works without one | set `LLM_PROVIDER=gemini` + `LLM_API_KEY`, then `pnpm run llm:check` |

### Environment (`backend/.env`, all validated at boot by `src/config/env.ts`)
| Variable | Default / example | Notes |
|---|---|---|
| `PORT` | `4000` | API port |
| `DATABASE_URL` | `postgres://wayfare:wayfare@localhost:5434/wayfare` | |
| `SESSION_TTL_DAYS` | `30` | absolute session expiry |
| `AUTH_RATE_LIMIT_PER_MINUTE` | `20` | sign-in/up per IP |
| `TRUST_PROXY_HOPS` | `0` | set to 1 behind the Next.js server/proxy in production |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | MinIO values | production: real S3 + KMS (D10) |
| `LLM_PROVIDER` | `fake` | `fake` or `gemini` |
| `LLM_MODEL` | `gemini-3.5-flash` | `gemini-3.5-flash-lite` if overloaded |
| `LLM_API_KEY` | empty | **free tier → SAMPLE documents only** |
| `MALWARE_SCANNER` | `none` | refused when `NODE_ENV=production` (D9) |
| `PAYMENT_PROVIDER` | `dev` | test checkout; refused in production (D4) |
| `ASSESSMENT_PRICE_MINOR` / `ASSESSMENT_CURRENCY` | `500000` / `PKR` | placeholder price (Rs 5,000) |

Never commit `.env`; never paste keys into chat or logs.

## Run (from the repo root)
```bash
pnpm install && pnpm run setup        # once
ADMIN_EMAIL=admin@example.com ADMIN_NAME="Admin" ADMIN_PASSWORD='…' pnpm run admin:create   # once
pnpm run dev:api                     # http://localhost:4000/api/v1/health , /health/ready
pnpm run dev:worker                  # jobs: document.analyze, source.reverify(-scan), maintenance.cleanup
```

## Scripts
| Command (root) | Does |
|---|---|
| `pnpm run dev:api` / `pnpm run dev:worker` | API / worker with watch |
| `pnpm --filter @wayfare/backend run build` | `nest build` → `dist/` (`start:prod`, `start:worker:prod` run it) |
| `pnpm run db:migrate` | apply migrations (0000–0008) with readable errors |
| `pnpm --filter @wayfare/backend run db:generate` | drizzle-kit: new migration from schema changes |
| `pnpm run admin:create` | create/promote a `platform_admin` from `ADMIN_*` env vars |
| `pnpm run llm:check` | one tiny request to the configured LLM; retries 5xx |
| `pnpm --filter @wayfare/backend run typecheck` · `pnpm --filter @wayfare/backend run lint` | tsc · oxlint |
| `pnpm --filter @wayfare/backend run test` · `pnpm run test:e2e` | unit (57) · e2e on PGlite (73, ~2 min) |

## Structure
```text
backend/
├── .claude/                 CLAUDE.md + skills/backend-feature (backend instructions for Claude)
├── drizzle.config.ts        schema → migrations
├── scripts/                 migrate.mjs, llm-check.mjs
├── src/
│   ├── main.ts / app.module.ts / app.setup.ts      HTTP API
│   ├── worker.ts / worker.module.ts                queue worker + cron schedules
│   ├── config/  common/  health/
│   ├── database/            schema/<domain>.ts, migrations/
│   ├── modules/             audit, auth, profiles, documents, verification, catalog, matching, roadmap, billing
│   ├── ai/                  LlmClient, providers (gemini, fake), agents/document-analysis
│   ├── jobs/                job names, payload schemas, schedules, handlers, pg-boss
│   ├── storage/             S3 object storage, malware-scanner port, file sniffing
│   └── scripts/create-admin.ts
└── test/                    *.e2e-spec.ts, helpers/ (test app, fakes), factories/
```

## API overview
Auth (`/auth/*`), student profile (`/profiles/me…`), documents (`/documents…`), matches (`/matches…`),
billing (`/billing/assessment…`), roadmap and tasks (`/roadmap…`), and admin (`/admin/*`: sources,
countries, portals, universities, programs + facts, conflicts, verification queue, attestation steps/rules).
Errors: `{ "error": { "code", "message", "details?", "requestId" } }`. Full reference:
`docs/API_DOCUMENTATION.md`; route → module → table map: `.claude/docs/FEATURE_MAP.md`.

## Status
T1–T10 built and tested. Payment runs in **test mode** only. No catalog or attestation data is seeded on
purpose — admins enter verified facts. What's left: `.claude/docs/REMAINING_WORK.md`.
