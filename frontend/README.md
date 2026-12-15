# Wayfare — Frontend (`@wayfare/frontend`)

Next.js 16 (App Router, React 19, Tailwind v4) web app for students and admins. A thin BFF: every page
and server action talks to the NestJS API; there is no database or business logic here.

Part of the Wayfare monorepo — see the root `README.md` and `.claude/docs/HANDOFF.md` for the whole picture.

## What it needs to run

| Dependency | Why | How |
|---|---|---|
| Node 22+, pnpm 12 | toolchain | `node -v`, `pnpm -v` |
| `@wayfare/shared` built | zod contracts imported by pages/actions | `pnpm run build:shared` (repo root) |
| Backend API running | all data | `pnpm run dev:api` (repo root) → http://localhost:4000/api/v1/health |
| `frontend/.env.local` | `API_URL` | created by `pnpm run setup`, or copy `.env.example` |

`frontend/.env.local`:
```bash
API_URL=http://localhost:4000/api/v1   # server-side only; never NEXT_PUBLIC_
```

## Run (from the repo root)
```bash
pnpm install            # once, at the root (workspaces)
pnpm run setup          # once: env files, Docker, shared build, migrations
pnpm run dev:api        # terminal 1
pnpm run dev:worker     # terminal 2 (document reading, re-verification)
pnpm run dev:web        # terminal 3 → http://localhost:3000
```

## Scripts
| Command (root) | Does |
|---|---|
| `pnpm run dev:web` | `next dev` on :3000 |
| `pnpm --filter @wayfare/frontend run build` | production build (fetches Google Fonts — needs internet) |
| `pnpm --filter @wayfare/frontend run start` | serve the build |
| `pnpm --filter @wayfare/frontend run typecheck` | `next typegen && tsc --noEmit` |
| `pnpm --filter @wayfare/frontend run lint` | eslint |
| `pnpm --filter @wayfare/frontend run test` | vitest (`src/**/*.test.ts`) |

## Structure
```text
frontend/
├── AGENTS.md                 Next 16 notes for AI agents (maintained by next dev)
├── .claude/                  CLAUDE.md + skills/frontend-feature (frontend instructions for Claude)
├── next.config.ts            cacheComponents, partialPrefetching, Tailwind via turbopack
└── src/
    ├── app/
    │   ├── (auth)/           sign-in, sign-up
    │   ├── (student)/        dashboard, profile, documents, matches, assessment, roadmap, tasks
    │   ├── (admin)/admin/    sources, portals, universities, programs, queue, attestation
    │   ├── layout.tsx        fonts + globals
    │   └── globals.css       design tokens (@theme)
    ├── components/ui/        Button, TextField, SelectField, FormAlert, ProgressBar, StatusTag, SourceBadge
    ├── features/<domain>/    auth, profile, documents, catalog, matching, billing, roadmap
    │                         (data.ts · actions.ts · form-data.ts · labels.ts · components/ · *.test.ts)
    └── lib/                  api client (server-only), auth (session cookie, requireRole), forms helpers, env
```

## Screens
- **Student:** sign up/in → dashboard → profile (education, English tests, plans, completeness) →
  documents (upload, AI reading, confirm) → matches (meets / doesn't meet / uncertain + why, shortlist) →
  assessment (test checkout) → roadmap (attestation checklist) → tasks (week by week).
- **Admin** (`platform_admin`): sources, portals, universities, programs (requirements with automatic
  checks, English requirements, deadlines), verification queue (changes, conflicts), attestation steps and rules.

## Rules this UI enforces
No guarantees and no "% chance" anywhere; every fact shows its source and verification date; stale and
conflicting facts are labelled; processing times are estimates; test payments are labelled as test.

## Status
All T1–T10 screens built; 33 tests. What's left: `.claude/docs/REMAINING_WORK.md` (repo root).
