# Wayfare frontend — Claude instructions (`frontend/`)

This file adds frontend specifics to the root `.claude/CLAUDE.md` (product rules, stack, standards — those
still apply in full). New to the project? Read `.claude/docs/HANDOFF.md` at the repo root first.

## What this app is
Next.js **16.4** (App Router, React Server Components, `cacheComponents: true`) + React **19** +
Tailwind **v4** + TypeScript strict. It is the **UI and a thin BFF**: pages and server actions call the
NestJS API (`API_URL`, default `http://localhost:4000/api/v1`) with the session token from an httpOnly
cookie. **No business logic, no DB, no S3 or LLM access here — ever.**

It can't run alone: it needs the `@wayfare/shared` workspace (built) and the backend API running.

## Before writing Next.js code
1. Read `frontend/AGENTS.md` — Next 16 is not the Next.js in your training data.
2. Read the relevant guide in `frontend/node_modules/next/dist/docs/` and follow it over memory.
3. Typed routes: `PageProps<'/matches/[id]'>`, `LayoutProps` are global types from `next typegen`
   (`pnpm --filter @wayfare/frontend run typecheck` runs typegen first).

## Map
| Path | What |
|---|---|
| `src/app/(auth)/` | `/sign-in`, `/sign-up` |
| `src/app/(student)/` | `/dashboard`, `/profile`, `/documents`, `/documents/[id]` (+ `download` route), `/matches`, `/matches/[id]`, `/assessment`, `/assessment/test-checkout/[id]`, `/roadmap`, `/tasks` — nav in `(student)/layout.tsx` |
| `src/app/(admin)/admin/` | `/admin`, `sources`, `sources/[id]`, `portals`, `universities`, `universities/[id]`, `programs`, `programs/new`, `programs/[id]`, `queue`, `attestation` — nav in `(admin)/layout.tsx`; each page calls `requireRole('platform_admin')` (404 for others) |
| `src/components/ui/` | Primitives: `Button`, `TextField`, `SelectField`, `FormAlert`, `ProgressBar`, `StatusTag`, `SourceBadge` |
| `src/features/<domain>/` | `auth`, `profile`, `documents`, `catalog` (admin CRUD + verification UI), `matching`, `billing`, `roadmap` (student roadmap/tasks + admin attestation) |
| `src/lib/api/client.ts` | `apiRequest(path, schema \| null, { method, body, headers, authenticated })` — server-only; parses every response with a shared zod schema; throws `ApiError` |
| `src/lib/auth/` | `getCurrentUser`, `requireUser`, `requireRole` (cached per request); cookie `wf_session` (`__Host-wf_session` in prod) |
| `src/lib/forms/` | `validateForApi`, `formStateFromApiError`, `IDLE`/`FormState`, `keepValuesOnSubmit` |
| `src/lib/env.ts` | `serverEnv()` — `API_URL`, validated lazily |
| `src/app/globals.css` | Design tokens, light + dark "glass" theme (`@theme inline` over CSS variables): ink, teal (accent), on-teal, brass (progress), rust (urgency only), paper, surface, line, status-*; `glass` utilities |

Feature folder convention: `data.ts` (`import 'server-only'`, `cache()`-wrapped reads), `actions.ts`
(`'use server'`), `form-data.ts` (FormData → API input), `labels.ts` (enum → copy), `components/`,
`<domain>.test.ts`.

## Patterns you must reuse
- **Pages:** static shell + `<Suspense>` child that calls `requireRole()` then data functions
  (cookies are dynamic; `cacheComponents` requires this split). Copy any existing page.
- **Admin forms:** server component pages composing `ActionForm` + `FormText/FormSelect/FormTextarea/
  FormCheckbox(es)` from `features/catalog/components/` — fields read their own errors from context.
- **Server actions:** shape input with `form-data.ts` → `validateForApi(sharedSchema, input)` → `apiRequest`
  → `refresh()` from `next/cache`. Send the **input**, not the zod output (that was the T2 bug).
  Map nested API error paths to field names (`ruleFieldNames`, `flatten`).
- **Trust UI (product rules):** every fact renders `SourceBadge` (link, verified date, confidence, stale
  and conflict warnings). Matches show verdict + reason, never a percentage. Processing times say
  "estimate"; fees say "verify the current fee". Payment test mode is labelled "no real money moves".
- Client components only at interactive leaves (`'use client'`): shortlist button, task status select,
  roadmap generate button, upload form, billing forms.

## Commands (from repo root)
```bash
pnpm run dev:web                       # http://localhost:3000 (needs API on :4000)
pnpm --filter @wayfare/frontend run typecheck         # next typegen + tsc
pnpm --filter @wayfare/frontend run lint              # eslint
pnpm --filter @wayfare/frontend run test              # vitest (src/**/*.test.ts)
pnpm --filter @wayfare/frontend run build             # next build (needs internet for Google Fonts)
```

## Status and what's left (frontend)
Done: every screen for T1–T10 (33 tests). Left, see `.claude/docs/REMAINING_WORK.md`:
- Live click-through + Playwright e2e of the full student/admin path.
- Dashboard summary (matches, roadmap progress, at-risk tasks).
- TOEFL new 1–6 scale in the English test form (with the shared contract change).
- Real payment provider redirect + failed/cancelled states (after D4).
- Email verification / password reset pages (after D6). Marketing landing + free readiness check.
- Copy confirmed extraction values into the profile (needs an API endpoint first).

Recipe for new UI in this codebase: skill `frontend-feature` (`frontend/.claude/skills/`). General rules:
root skill `frontend-development`. Gotchas: `.claude/docs/GOTCHAS.md` → Frontend.
