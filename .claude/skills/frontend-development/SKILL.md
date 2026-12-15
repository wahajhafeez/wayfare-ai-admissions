---
name: frontend-development
description: Next.js 16 App Router + React 19 + Tailwind v4 conventions for the Wayfare web app — routing, data fetching from the NestJS API, design tokens, trust/sourcing UI patterns and accessibility. Use for any work in frontend/.
---

# Frontend development — Wayfare (`frontend/`)

## Before writing code
1. Read `frontend/AGENTS.md`. Next 16 has breaking changes vs. older knowledge.
2. Open the relevant guide in `frontend/node_modules/next/dist/docs/` (routing, caching,
   `cacheComponents`, server actions) and follow it over memory. Heed deprecation notices.
3. `next.config.ts` has `cacheComponents: true` — data that's per-user must not be cached across users.

## Structure (as built)
```text
src/app/
  page.tsx              landing
  (auth)/               sign-in, sign-up
  (student)/            dashboard, profile, documents, documents/[id], matches, matches/[id],
                        assessment, assessment/test-checkout/[id], roadmap, tasks
  (admin)/admin/        index, sources(/[id]), portals, universities(/[id]), programs(/new, /[id]),
                        queue, attestation   — platform_admin only (404 otherwise)
src/components/ui/      primitives: Button, TextField, SelectField, FormAlert, ProgressBar, StatusTag, SourceBadge
src/features/<domain>/  auth, profile, documents, catalog, matching, billing, roadmap —
                        data.ts (server-only reads), actions.ts (server actions), form-data.ts,
                        labels.ts, components/, *.test.ts
src/lib/api/            server-only typed API client (`apiRequest(path, schema, {method, body, headers})`)
src/lib/auth/           session cookie + `requireRole()`
src/lib/forms/          `validateForApi`, `formStateFromApiError`, `keepValuesOnSubmit`
```
Not built yet: `(marketing)` free readiness check, verify-email. Recipe for a new page/form:
`frontend/.claude/skills/frontend-feature`.

## Data flow
- Server Components fetch through `lib/api`, forwarding the session cookie; parse responses with
  `@wayfare/shared` schemas (never `as`).
- Mutations: server actions calling the API. No business logic in server actions — validate input
  with the shared schema, call the API, revalidate.
- No direct DB, S3 or LLM access from the frontend, ever. Uploads use API-issued presigned URLs.
- `"use client"` only at interactive leaves (forms, uploaders, toggles).

## Design system (PDF §9)
- Tokens in `src/app/globals.css` `@theme`: `ink`, `teal` (primary action), `brass` (progress),
  `rust` (**genuine urgency only**), `paper` (background), `line`, `status-*`.
  Use classes like `bg-paper text-ink`, `bg-teal`, `text-brass`. No raw hex in components.
- Type: `font-serif` for headings/editorial, `font-sans` UI, `font-mono` for data labels
  (deadlines, CGPA, confidence).
- Components: status tags (On track / In progress / Needs attention), progress bars for profile
  completeness & roadmap, row-cards instead of dense tables on mobile.

## Trust patterns (mandatory)
- Every fact (deadline, requirement, fee, scholarship) shows a `SourceBadge`: source link,
  "verified <date>", and a stale warning if past `nextVerificationDue`.
- Conflicts render exactly: **"Conflicting information found — flagged for verification"**.
- AI extractions show confidence; low confidence → "Low confidence — please confirm" with an edit action.
- Match results: "Meets / Doesn't meet yet / Uncertain" + reason. Never a percentage, never "likely".
- Deadlines carry "verify before relying on this" until the source is fresh.
- Persistent "assist, not guarantee" framing near match and scholarship results.

## Quality bar
- Accessible: semantic HTML, labelled inputs, visible focus, keyboard reachable, contrast AA.
- Mobile-first (most users are on phones). Test at 360px width.
- Forms: zod schema from shared, inline errors, disabled + pending state on submit.
- Copy: direct, plain English; no hype.
- Tests: Vitest for pure helpers and non-trivial components (`*.test.tsx` next to the file).
