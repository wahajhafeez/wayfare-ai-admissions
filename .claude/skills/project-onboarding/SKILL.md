---
name: project-onboarding
description: First steps when a new developer or a new Claude session picks up Wayfare — what to read in which order, how to confirm the project runs and tests pass, and how to report current status and next steps. Use at the start of a session on an unfamiliar copy of the repo, or when asked "what's done / what's left".
---

# Project onboarding — Wayfare

## 1. Read, in this order (stop when you have what you need)
1. `.claude/docs/HANDOFF.md` — what it is, status table, how to run, decisions, working agreements.
2. `.claude/CLAUDE.md` — product rules (non-negotiable), stack, standards.
3. The workspace you'll touch: `frontend/.claude/CLAUDE.md` or `backend/.claude/CLAUDE.md`.
4. `.claude/docs/REMAINING_WORK.md` → `docs/PHASE_2_BACKLOG.md` for what's left.
5. `.claude/docs/FEATURE_MAP.md` when you need to find where a feature lives.
6. `.claude/docs/GOTCHAS.md` before debugging anything environmental.

The product strategy PDF is the source of truth for scope. It lives in the claude.ai Project, not the
repo; `docs/PROJECT_OVERVIEW.md` condenses it. If a decision depends on PDF detail you can't see, ask.

## 2. Confirm the copy is healthy (don't trust the docs blindly)
```bash
node -v && pnpm -v                # Node 22+, pnpm 12
pnpm install
pnpm run setup                     # env files, Docker services, shared build, migrations
pnpm run doctor                    # everything green?
pnpm run typecheck && pnpm run lint && pnpm test
pnpm run test:e2e       # ~2 min, PGlite
```
Expected at handoff: shared 24 · backend unit 57 · backend e2e 73 · frontend 33 tests, all green.
If counts differ, someone changed code since — read `docs/IMPLEMENTATION_PROGRESS.md` changelog.

Never read `.env` files (denied in settings). If a key is missing, ask the owner.

## 3. Report status to the user
Short and factual:
- What runs / what fails (with the exact error and file).
- Done: T0–T10 (T10 test mode only). Not done: verified data, real payments, deployment, live browser test.
- The single next step you recommend, picked from P0 in `REMAINING_WORK.md`.

## 4. Then work
- Feature or fix spanning workspaces → skill `fullstack-development`; one ticket-sized change at a time
  following skill `ticket-workflow` (schema → API → UI → tests → docs).
- Entering facts → skill `verified-data-entry`. Machine/env problems → skill `local-setup`.
- Keep `docs/IMPLEMENTATION_PROGRESS.md` and `.claude/docs/REMAINING_WORK.md` current when something closes.
