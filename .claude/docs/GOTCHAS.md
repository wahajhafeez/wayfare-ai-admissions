# Wayfare — Gotchas (things that already bit us)

Each of these cost real time once. Check here before debugging from scratch.

## Setup / tooling

| Symptom | Cause | Fix |
|---|---|---|
| `npm install` was run by mistake, or a `package-lock.json` appears | The repo is pnpm-only (company rule 5.0) | Delete `package-lock.json` and `node_modules`, then `pnpm install --frozen-lockfile`. `packageManager` pins `pnpm@12.23.0` |
| API or worker stops at start with `Invalid environment configuration … NODE_ENV` | `NODE_ENV` is required and has no default (so a deployment can never start in dev mode by accident) | Add `NODE_ENV=development` to `backend/.env` |
| `dev:api` / `dev:worker` exit at once with code 3221225773 or `VirtualAlloc failed` | The PC ran out of memory (two TypeScript watchers + Docker + other projects) | Close other projects, or run compiled builds as `start-demo.cmd` does |
| API crashes `ECONNREFUSED 127.0.0.1:5434` | Docker containers not running | Open Docker Desktop, `pnpm run db:up`. Containers are `restart: unless-stopped`, so they return after a reboot once Docker starts |
| API / `doctor` says `Connection terminated unexpectedly` on the DB port, but `docker compose ps` shows Postgres healthy | Another listener on the same port, bound to `127.0.0.1`, wins over Docker's `0.0.0.0` binding. Seen 2026-12-20 on Windows: `wslrelay.exe` forwarding a Postgres inside WSL2 on 5433, after a Windows PostgreSQL 18 service on the same port | `netstat -ano \| findstr :<port>` → one PID only (Docker). That is why the host port is now 5434 |
| `start-demo.cmd` ends with `ngrok did not start` and `demo-logs\ngrok.log` says `agent version … too old` | ngrok's account now requires agent ≥ 3.31; the installed `ngrok.exe` was 3.3.1 | `ngrok update` (or `winget upgrade ngrok.ngrok`), then `stop-demo.cmd` and `start-demo.cmd` again. The script now copies ngrok's own error into `demo-url.txt` |
| `minio/minio` image not found | MinIO removed its Docker Hub images (Sept 2026) | We use `cgr.dev/chainguard/minio:latest`; the bucket is created by `scripts/create-bucket.mjs` (run by `db:up`) — ADR-011 |
| Types from `@wayfare/shared` look old / "export not found" | `shared/dist` not rebuilt | `pnpm run build:shared` after **every** change in `shared/src` (or keep `pnpm run dev:shared` running) |
| `admin:create` "invalid email" | Credentials come from env vars, not prompts | `ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD='…' pnpm run admin:create` |
| Commands fail when run inside `backend/` or `frontend/` | Workspace scripts expect the root | Run from the repo root, or use `pnpm --filter @wayfare/backend run <script>` |
| `pnpm setup` / `pnpm doctor` do something unrelated | Both are pnpm's own built-in commands and win over our scripts | Always write `pnpm run setup` and `pnpm run doctor` |
| `ADMIN_EMAIL=… pnpm run admin:create` fails in PowerShell | `VAR=value command` is bash syntax | Use Git Bash, or in PowerShell set `$env:ADMIN_EMAIL`, `$env:ADMIN_NAME`, `$env:ADMIN_PASSWORD` first and remove them after |
| A dependency "needs its build script" after install | pnpm blocks dependency build scripts; `pnpm-workspace.yaml` → `allowBuilds` lists the reviewed ones as `false` | Do not flip one to `true` without a review (security rule 5.3) |
| Port 3000 is already taken, or `pnpm run doctor` says "Web app is running on :3000" before you started it | Another project uses port 3000 (doctor only checks that the port answers) | Start the web app on another port: `PORT=3001 pnpm run dev:web` (PowerShell: `$env:PORT=3001` first), then open `http://localhost:3001` |
| `pnpm run setup` hangs at "Starting Postgres + MinIO" on a new machine | The first image download stalled (slow network, or the laptop went to sleep) | Stop it, run `docker compose pull` to see the progress, then `pnpm run setup` again |
| `docker compose up` says the image digest was not found after you changed a tag | Images are pinned by digest in `docker-compose.yml` (security rule 5.5) | Pull the tag, then copy the new digest as the comment in that file explains |
| `admin:create` used to stop a running `dev:api` | Fixed 2026-12-15: it builds into `backend/dist-scripts`, not `backend/dist` | Nothing to do; if `[dev: fetch failed]` appears, check that `dev:api` is still running |
| Document reading never finishes | Worker not running | `pnpm run dev:worker` (third terminal). `pnpm run doctor` reports it |

## Looking at the UI without Docker

`backend/test/dev-harness.e2e-spec.ts` boots the real API on :4000 with an in-memory Postgres and TEST data
(3 programs, 1 attestation step, admin `student1@example.com`, student `student2@example.com`, password as in
`test/factories/users.ts`). Uploads don't work there (storage is a fake). From `backend/`:
`HARNESS=1 pnpm exec vitest run --config vitest.config.e2e.ts test/dev-harness.e2e-spec.ts`, then in `frontend/`:
`API_URL=http://localhost:4000/api/v1 pnpm exec next dev`. It is skipped in the normal suite.

## Frontend (Next.js 16)

| Symptom | Cause | Fix |
|---|---|---|
| Code from memory doesn't compile / behaves oddly | Next 16 differs from older versions (`cacheComponents`, typed `PageProps<'/route'>`, `refresh()` from `next/cache`) | Read `frontend/AGENTS.md` and `frontend/node_modules/next/dist/docs/` first |
| `tsc` errors about `PageProps` / route types | Route types not generated | `pnpm exec next typegen` (in `frontend/`) before `tsc` |
| Build error: `usePathname()` in a Client Component outside of `<Suspense>` | `cacheComponents` on a dynamic route | Wrap the client component in `<Suspense>` with a static fallback (see `NavLinks` in `app/(student)/layout.tsx`) |
| Build error: dynamic data outside `<Suspense>` | `cacheComponents: true` | Read cookies/session inside a component wrapped in `<Suspense>` (see any page: `requireRole()` is called inside the suspended child) |
| `next build` fails offline fetching Google Fonts | `next/font/google` downloads at build time | Build with internet; in a sandbox without network, temporarily stub the fonts in `src/app/layout.tsx` and **restore** after |
| Form saves silently fail with 400 | Server action sent the **zod output** (defaults like `division: null`) instead of the user's input | Use `validateForApi(schema, input)` from `lib/forms/form-state.ts` — validates, then sends the input (the T2 bug) |
| Form clears everything the user typed on a validation error | React 19 resets forms after an action | Wrap with `keepValuesOnSubmit(action)` (used inside `ActionForm`) |
| Field errors don't appear on nested inputs (`rule.minValue`, `conditions.portalTypes`) | API error paths ≠ form field names | Map them (`ruleFieldNames` in `features/catalog/actions.ts`, `flatten` in `features/roadmap/admin-actions.ts`) |
| Need a custom header (e.g. `Idempotency-Key`) | — | `apiRequest(path, schema, { headers: {...} })` in `lib/api/client.ts` |

## Backend (NestJS 12 ESM)

| Symptom | Cause | Fix |
|---|---|---|
| `Cannot find module './x'` at runtime | ESM/nodenext | Relative imports need the `.js` extension |
| `oxlint` prints nothing in some shells/CI | Output format detection | `pnpm exec oxlint --format=default src test` |
| e2e test hangs forever (PGlite) | A repository call inside a transaction used the global `db` instead of `tx` → deadlock on PGlite's single connection | Pass `tx` everywhere inside `db.transaction(...)` (type `Tx`) |
| POST that isn't a create returns 201 | Nest default | `@HttpCode(200)` (verify, resolve, roadmap generate, test-payment complete) |
| e2e fails with `PGlite failed to initialize properly` / `Worker exited unexpectedly` while the dev servers run | Not enough free memory on a 16 GB laptop (each e2e worker starts a WASM Postgres) | Stop `dev:api`, `dev:worker` and `dev:web` (and other heavy apps), then run `pnpm run test:e2e` again |
| e2e workers die with `Fatal process out of memory: Zone`, or hooks time out at 10 s | One PGlite (WASM Postgres) per test file, all in parallel | `vitest.config.e2e.ts` caps it at `maxWorkers: 2` and `hookTimeout: 60_000`; keep those |
| A stored document's key ends in `.verified` | Uploads are checked on a server-side copy; the key the upload link was signed for is deleted | Expected. Tests: look for `${key}.verified` |
| e2e suite takes ~2 min | PGlite runs real migrations per file | Normal. Run one file: `pnpm exec vitest run --config vitest.config.e2e.ts test/roadmap.e2e-spec.ts` |
| Changing a constructor of `JobHandlers` breaks `document-analysis.e2e-spec.ts` | The test builds `JobHandlers` by hand | Update the test's constructor call |

## AI / Gemini

| Symptom | Cause | Fix |
|---|---|---|
| `llm:check` → 503 / 504 | Google overload, not your key | Script retries with backoff; or `LLM_MODEL=gemini-3.5-flash-lite pnpm run llm:check` |
| Worried about privacy | Free tier may use inputs for training | **Only SAMPLE documents** on the free tier; pick a paid provider before real students (Phase 2) |
| Wrong document type uploaded | — | The agent flags it with low confidence; the UI says so. That's intended |

## Product traps (not bugs — don't "fix" them)

- Matches show "uncertain" a lot → requirements have no `rule`, grades are on another scale, or a
  different English test. That's correct behaviour; add a rule from the source, never convert grades.
- Empty catalog / empty checklist → no verified data entered yet. Don't seed from memory or the PDF.
- A program flips to `needs_reverification` → its source page changed. An admin re-checks the facts
  and sets it back to `active` by hand (no auto-revert yet).
- TOEFL iBT changed to a 1–6 band scale in Jan 2026; the profile still stores 0–120. Matcher says
  "uncertain" when scales differ. Fix is in Phase 2.
- Test checkout page exists only with `PAYMENT_PROVIDER=dev`; production refuses that provider.

| Symptom | Cause / fix |
|---|---|
| `ERR_PNPM_UNSUPPORTED_ENGINE` for `@nestjs/schematics@12.0.12` / `@angular-devkit/schematics-cli@22.2.3` (wants `^22.22.3`) | Node 22.21 or older. `nvm install 22.23.5 && nvm use 22.23.5` (the `.nvmrc` version), then `pnpm install --frozen-lockfile`. The warning also fires before every `pnpm run …` because `verifyDepsBeforeRun` re-checks; the command itself still runs. |
| Deployed API answers 404 to everything (even sign-in) | `API_GATEWAY_SECRET` is set on the API but the caller (Vercel env, `demo:seed`) does not send the same value in `x-wayfare-gateway`. Health stays open, so the service looks up. |
| Hosted Postgres: `ENETUNREACH` / connects then hangs | Supabase's direct host is IPv6-only and Render has no IPv6: use the session pooler URL (port 5432) with `DATABASE_SSL=require`. Keep `DATABASE_POOL_MAX` + `QUEUE_POOL_MAX` under the pooler's limit (~15 free). |
| `admin:create` says the email already has an account | Sign-up is public: use a fresh email, or `ADMIN_PROMOTE=1` (resets the password to `ADMIN_PASSWORD` and signs out every session of that account). |
| `demo:seed` refuses a hosted API | It needs `DEMO_SEED_ALLOW_REMOTE=1`, an `https://` `API_URL`, the `API_GATEWAY_SECRET`, and a `DEMO_PASSWORD` of your own (12+; the local default is in the public repo). |
