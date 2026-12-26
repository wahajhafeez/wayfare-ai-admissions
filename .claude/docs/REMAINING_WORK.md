# Wayfare — Remaining work (short, prioritized)

**How work is done (Wahaj, 2026-12-15):** every piece of work is its own branch (`fix/…`, `feat/…`, `chore/…`).
A security-focused review agent reviews the branch diff; its "fix first" items are fixed on the branch, then the
branch is merged into **`stage`**. Nothing is pushed to a remote unless Wahaj asks. `main` is the state as handed
over; `stage` is the reviewed line.

Full detail with research notes and links: **`docs/PHASE_2_BACKLOG.md`**. Tick items there as they close
and update `docs/IMPLEMENTATION_PROGRESS.md`.

## Student experience (Wahaj, 2026-12-17: "the UI felt bad; it must be smooth")
- [x] Journey: dashboard with the next step, a 5-step stepper, at-a-glance tiles and "what needs you"; a
  next-step bar at the end of every student page; navigation that marks the current page and scrolls on phones;
  loading skeletons (branch `feat/student-journey-ux`, 2026-12-17). Logic in `frontend/src/features/journey/`.
- [x] Task board (To do / In progress / Done, with a by-week view) and the profile as three folding steps
  (branch `feat/tasks-board-profile-steps`, 2026-12-18).
- [x] Landing page, sign-in / sign-up layout, and profile steps that stay open after a save (Wahaj's call)
  (branch `feat/landing-auth-ux`, 2026-12-18).
- [x] **Dark "glass" theme** (Wahaj, 2026-12-19; branch `feat/dark-glass-theme`, 2026-12-23): light + dark,
  translucent sidebar / top bar / content sheet, Inter, 18px radii, theme switch; applied to every student,
  admin, landing and auth screen through the token layer and `components/layout/app-shell.tsx`. Prototype:
  `claude/ui-prototype-glass.html` in the claude.ai Project.
- [ ] Still rough: the document reading (review) screen and the admin forms kept their layout (only restyled).
  (Drag-and-drop on the upload form done 2026-12-26, branch `feat/upload-dropzone`.)
- [ ] Look at it in a real browser on the Windows machine with Docker data (so far checked on the review
  harness with TEST data, desktop 1100 px and phone 390 px).

## P0 — before any real student
- [x] **Live click-through of T1–T10** in a browser, done 2026-12-14 with TEST data on the Windows laptop (sign-up → profile →
  upload → AI reading → admin catalog and attestation → match → shortlist → test checkout → roadmap → tasks →
  conflict flag). Everything works; what it found is under "Found in the click-through" below.
- [ ] Playwright e2e for that path (needs `@playwright/test`, a new dependency: ask first).
- [ ] **Verified catalog data** via `/admin`: start with TU Delft MSc CS, UvA MSc Software Engineering, Twente CS, then 5–10 German English-taught master's (Uni-Assist). Every fact re-checked on the official page (skill `verified-data-entry`).
- [ ] **Attestation steps + rules** via `/admin/attestation`: HEC degree attestation, IBCC equivalence (Matric/FSc, O/A levels), MOFA vs apostille, sworn translation, APS (Germany) — official pages only.
- [x] **TOEFL iBT new scale** (1–6 in half points from 21 Jan 2026; 0–120 before — ETS "Understand your scores",
  checked 2026-12-26). (done 2026-12-26, branch `feat/toefl-ibt-scale`) `scoreBandFor()` in `shared/src/profile.ts`
  picks the scale from the test date (score) or the number (requirement); both scales validate; the matcher's
  "never compare across scales" rule now uses the shared `toeflScaleOf`. The profile form shows which scale applies.
  Stored as stated, never converted (ADR-008).
- [ ] **Paid LLM tier** + consent copy matching the real provider (free tier may train on inputs).

## P0 — code review findings (2026-12-13)

Found by a full read of `backend/src`, `frontend/src` and `shared/src`. No Critical finding. Each item names
the file to start in. Items marked **(S)** touch login, permissions or payments: they need written security
criteria in the ticket first and a security-trained reviewer (security rules 3.1, 6.2).

Wrong facts shown to students (product rules 2 and 3):
- [x] **Roadmap kept old deadlines** (fixed 2026-12-14). The saved plan is compared with today's facts on every
  read: a task whose fact changed gets `changedSincePlan`, the roadmap gets `isOutdated`, and a task's source
  now carries the fact's own stale / conflict state. Nothing is rewritten until the student rebuilds.
  `backend/src/modules/roadmap/engine.ts` (`diffAgainstLivePlan`), `roadmap.service.ts`; 5 unit + 1 e2e test.
- [x] **Re-verification can mark a changed page "verified".** The content-hash baseline is taken on the first job
  run, not when the admin verified. `backend/src/modules/verification/source-check.service.ts`. (fixed 2026-12-15) Saving or verifying a source now queues its baseline check at once; the scan also picks up any source without a baseline.
- [x] **Roadmap engine invents facts and attaches a source to them** (14-day default processing time, a fixed
  document list, English-test timing). `backend/src/modules/roadmap/engine.ts`. (fixed 2026-12-15) No default processing time (a step without one has no date), no invented document list, buffers are labelled as Wayfare's own.
- [x] **Subject rule gives a false `meets`** through two-way substring matching ("Art" matches "Artificial
  Intelligence"). `backend/src/modules/matching/matcher.ts` (`case 'subject'`). (fixed 2026-12-15) Whole-word match, one direction only.
- [x] **Parallel facts are resolved silently.** `appliesTo` on deadlines is ignored and duplicate English
  requirements count as alternatives; no partial unique indexes. `matcher.ts`, `schema/catalog.ts`. (fixed 2026-12-15) in code: other deadlines for the intake are returned (`otherDeadlines`) and shown; two minimums for one test are no longer alternatives. Still open: partial unique indexes (needs a migration and a decision on what counts as a duplicate).
- [x] **Attestation rules have no source, no verification log and no transaction.**
  `backend/src/modules/roadmap/attestation.service.ts` (`saveRule`). (fixed 2026-12-15) One transaction; the change is logged against the step and its source. Still open: a `source_id` of the rule's own (migration + form field).
- [x] Deadlines on `/matches` and `/roadmap` render without a source or stale/conflict marker.
  `frontend/src/app/(student)/matches/page.tsx`, `roadmap/page.tsx`. (fixed 2026-12-15)
- [x] Programs in `needs_reverification` vanish from matches, shortlist and roadmap with no notice. (fixed 2026-12-15) They stay listed with a notice and every verdict is `uncertain`.

Found in the click-through (2026-12-14):
- [x] A student who opens `/admin` gets the 404, but the admin navigation (Queue, Sources, …) is rendered
  around it. `frontend/src/app/(admin)/layout.tsx`: render the nav only after the role check. (fixed 2026-12-15)
- [x] An admin who signs in lands on the student `/dashboard`; send `platform_admin` to `/admin`. (fixed 2026-12-15)
- [x] Copy: degree level option reads "Phd" (should be "PhD") in the program form; the profile English-test
  card still says "once matching is available". (fixed 2026-12-15)
- [x] With `LLM_PROVIDER=fake` every document shows "This doesn't look like the type you chose"; make the fake
  reading say it is a placeholder instead. (fixed 2026-12-15) The placeholder repeats the chosen type.
- [ ] Once, the API and worker watchers recompiled about 13 times in 2 minutes with no file change, so the API
  refused connections. Not reproduced; cause unknown. If it returns, run `nest start --watch` with
  `TSC_WATCHFILE` diagnostics before guessing.
- [x] `pnpm run admin:create` deletes `backend/dist` under a running `dev:api` (see GOTCHAS). Build it to its
  own folder. (fixed 2026-12-15) It builds into `backend/dist-scripts`.

Follow-ups from the security review of 2026-12-15 (all Low; branch `fix/upload-claim-recovery`, 2026-12-17):
- [x] An upload whose verification crashed between claim and finish answers "still being checked" until the
  60-minute sweep. Allow a re-claim when the row's `updatedAt` is older than about 2 minutes.
  `backend/src/modules/documents/documents.service.ts` (`completeUpload`).
- [x] The stale-upload sweeps filter on `createdAt`, so a verification that starts more than 60 minutes after
  the upload was created can be swept mid-check. Filter on `updatedAt` or skip keys ending in `.verified`.
- [x] `runAnalysis` reject branches delete only `storageKey`; reuse `deleteObjects` so a stray upload key goes too.
- [x] The DNS pre-check in the page fetcher is outside the 60 s deadline; check `deadline.aborted` before each hop.
- [x] `NODE_ENV=test` is accepted only under the test runner, and the API logs a start-up warning naming each
  active dev-only provider (2026-12-17). Still to do at deploy (D5): pin `NODE_ENV=production` in the manifest.
- [x] (review of 2026-12-17) Rejected uploads: every later `complete` call deletes what was left, and a size
  mismatch now goes through the claim like every other outcome (branch `fix/rejected-upload-cleanup`, 2026-12-18).
- [x] (review of 2026-12-18) The maintenance job sweeps rejected uploads older than an hour; `deleteObjects` always
  tries both keys; the rejection is audited before the delete (branch `fix/rejected-upload-sweep`, 2026-12-18).
- [x] (review of 2026-12-18) The sweep is sequential, up to 400 rows per run, with no time budget: during a
  storage outage `maintenance.cleanup` can outlive its 600 s expiry and overlap the next run. (fixed 2026-12-26,
  branch `fix/review-lows`) The sweep stops after 5 minutes or 10 failures in a row and logs what is left; a row whose
  delete failed is touched so it moves behind the others (a few poison keys cannot block the sweep);
  `failStuckAnalyses` and the session purge run before it. e2e tests in `documents.e2e-spec.ts`.
- [x] (review of 2026-12-18) `POST /documents/:id/complete` has no throttle. (fixed 2026-12-26, branch
  `fix/review-lows`) 30 per minute **per user** (`UserThrottlerGuard`, keyed by session user, not address — behind
  the BFF every request shares one address); throttler config now lives in the global `RateLimitModule`.
- [ ] A `claim_token` column would be cleaner than fencing on `updatedAt`.
- [x] The review harness matches the `*.e2e-spec.ts` glob: a CI run with `HARNESS=1` would hang. (fixed 2026-12-26)
  `vitest.config.e2e.ts` excludes it unless `HARNESS=1`; the run command in the file is unchanged.
- [ ] Two worker replicas could race when a queue's policy changes; a request refused by the `exclusive` policy
  waits for the 45-minute sweep. Bucket lifecycle rule for upload keys without `.verified` (D10).

Security:
- [x] **(S) Production gates depend on `NODE_ENV`, which defaults to `development`.** With it unset the test
  payment provider, the no-op malware scanner and the fake LLM are all active, so any student can grant
  themselves the paid plan. Make `NODE_ENV` required and choose providers by factory.
  `backend/src/config/env.ts`, `modules/billing/billing.module.ts`, `storage/storage.module.ts`. (fixed 2026-12-15, branch `fix/production-gates`) `NODE_ENV` is required with no default; each dev-only provider is built by a factory that refuses production.
- [x] **(S) No account lockout; the per-IP throttle does not work behind the BFF.** With `TRUST_PROXY_HOPS=0`
  every user shares one bucket; with `1` the forwarded IP is client-controlled. Add a per-email failure
  counter. `backend/src/modules/auth/`, `frontend/src/lib/api/client.ts`. (fixed 2026-12-26, branch `feat/auth-hardening`)
  `sign_in_failures` (migration 0009): each attempt is reserved atomically before the password check; the 10th attempt
  per normalized email within 15 min of the first → 15 min lock, known or unknown email alike, `429 RATE_LIMITED` +
  `Retry-After`, audit `auth.locked`; cleared on success; idle rows purged hourly by the cleanup job.
- [x] **(S) Only sign-in and sign-up are rate-limited.** `GET /matches` runs about 6 queries per program on a
  pool of 10. Add a global throttle and batch the program loading. (throttle done 2026-12-26, branch `feat/auth-hardening`)
  `UserRateLimitGuard` as a global guard between `SessionGuard` and `RolesGuard`: `USER_RATE_LIMIT_PER_MINUTE` (default
  300) per signed-in user across every route (one counter per user, not per handler). Program loading batched
  2026-12-26 (`perf/matches-batch-load`): `CatalogService.getPrograms(ids)` — six queries per list, not per program. Batching the program loading in `GET /matches` is still open (P2).
- [x] **Upload can be swapped after verification.** The presigned PUT URL stays valid after `/complete`.
  Copy to a final key or re-check the hash. `backend/src/modules/documents/documents.service.ts`. (fixed 2026-12-15) Checks run on a server-side copy under `<key>.verified`; only that copy is kept, and analysis re-checks the hash.
- [x] **Malware scan only runs for analysed documents.** Scan in `completeUpload`. (fixed 2026-12-15)
- [x] **SSRF in source re-verification.** Redirects are followed without re-checking https or private
  addresses, and the size cap is skipped for chunked bodies. `modules/verification/page-fetcher.ts`. (fixed 2026-12-15) Every redirect hop is re-checked (https, public address) and the body is read as a stream with the cap. DNS rebinding between check and connect is not closed: add network egress rules at deploy (D5).
- [x] **No timeouts** on S3, Postgres, the frontend API `fetch` or the upload XHR (security rule 4.13). (fixed 2026-12-15)
- [x] **(S) Server actions do not check the role themselves**; they rely on the API. Call `requireRole` first. (fixed 2026-12-15, branch `fix/production-gates`)
- [x] No security headers (CSP, HSTS, frame-ancestors) in `frontend/next.config.ts` or the API. (fixed 2026-12-15) except a `script-src` CSP for the web app (needs nonces; do it with D5).
- [ ] **(S) Sign-up reveals registered emails** (`409 EMAIL_TAKEN`); fix together with D6 email.
- [x] Sign-out did not clear the `__Host-` cookie in production (fixed 2026-12-13, with a test).

Reliability:
- [x] A document can stay in `processing` forever when the enqueue or the last job attempt fails. (fixed 2026-12-15) Failed enqueue reverts the status; the cleanup job fails analyses stuck for 45 minutes.
- [x] `singletonKey` does not dedupe on pg-boss 12 with the default queue policy, so jobs can run twice. (fixed 2026-12-15) Those queues use the `exclusive` policy. **Not yet run against a real Postgres**: start the worker once and check the log for "Recreating queue".
- [x] `source.reverify` is not idempotent across its two steps. (fixed 2026-12-15)
- [x] The "no probability" e2e check runs after `schema.parse`, which strips unknown keys; assert on the raw body. (fixed 2026-12-15) for matches. Catalog test still parses first.
- [x] Duplicate element ids across admin forms (`field-${name}`); use `useId()`. (fixed 2026-12-15)
- [x] Admin lists stop at 100 rows with no paging. (fixed 2026-12-26, branch `feat/admin-list-paging`) Programs, sources and
  universities read `?cursor=` and show "Next page →" / "← First page" (`features/catalog/components/pager.tsx`); a filter
  change starts from the first page. (Failed task/shortlist saves now show an error and there is an `error.tsx`: fixed 2026-12-15.)

Dependencies and tooling:
- [x] **cross-spawn 7.0.6** (dev only, through eslint) had one Critical and two High advisories on Windows.
  Forced to 7.1.2 with `overrides` in `pnpm-workspace.yaml` (2026-12-13). `pnpm audit`: no Critical or High left.
- [x] **vite 8.3.5** (dev only, through vitest): Critical, network-exposed dev server RCE (vulnerable <8.3.7). Bumped the
  root pin to 8.3.7 on 2026-12-26 (`chore/ci-workflow`); CI's `pnpm audit --audit-level high` would have failed on it.
- [ ] `pnpm audit` still lists 3 Moderate advisories: minimatch 10.2.6 (through `@nestjs/cli` and
  `eslint-config-next`, fixed in 11.0.8) and esbuild 0.18.20 (through `drizzle-kit`). Security rule 5.4 allows
  90 days (until 2027-03-13). Both are dev tools only.
- [x] Docker images in `docker-compose.yml` pinned by digest (2026-12-14). Update steps are in the file.
- [x] Before the repo goes to GitHub: CI workflow (secret scan, code scan, dependency audit, tests) and a
  pull-request template with the security checklist. (done 2026-12-26, branch `chore/ci-workflow`)
  `.github/workflows/ci.yml`: gitleaks over the full history, `pnpm audit --audit-level high`, typecheck + lint +
  unit + e2e (PGlite, no services), CodeQL `security-and-quality`; every action pinned to a commit SHA. First run
  happens on the first push — watch it; CodeQL needs code scanning enabled on the repo (free for public, GHAS for
  private repos: if it is refused, delete that job or make the repo public).

## P1 — to take money and go live
- [ ] **`script-src` CSP** (with D5): the theme-init inline script in `frontend/src/app/layout.tsx` is a static
  literal; allow it by **hash** (`'sha256-…'`), not a nonce — a nonce needs `headers()` in the root layout, which
  makes every route dynamic under `cacheComponents`. Move the literal to `src/lib/theme-init.ts` and compute the hash
  in `next.config.ts`.
- [ ] **D4 payment provider** for PKR: implement `PaymentProvider`, hosted checkout, signed webhook `POST /billing/webhook/:provider` → existing `markPaid`; failed/cancelled UI; refunds.
- [ ] Validate the assessment price (placeholder Rs 5,000 via `ASSESSMENT_PRICE_MINOR`).
- [ ] **D5 hosting (demo stack chosen 2026-12-27: Vercel + Render + Supabase/Neon + R2, `docs/DEPLOYMENT.md`; a real launch still needs D4/D9/D10 and `DEMO_MODE` off)** (web, API, worker) + managed Postgres with pgvector.
- [ ] **D10 storage** provider/region, SSE-KMS, least-privilege IAM.
- [ ] **D9 malware scanner** (production refuses `MALWARE_SCANNER=none`).
- [ ] **D6 email**: verification + password reset; later task reminders.
- [ ] Production hardening: secrets store, CSRF/rate-limit review, revoke update/delete on `audit_logs` for the app role.

## P2 — gaps in what's built
- [x] Copy student-confirmed extraction values into the profile. (done 2026-12-26, branch `feat/extraction-to-profile`)
  `GET /documents/:id/extraction/profile-changes` lists, value by value, what the reading would change on the linked
  qualification or test; `POST …/apply { sourceKeys }` copies the ticked ones through the profile's own schema (a half
  set is refused with field details) and marks them confirmed. Document page: "Use these values on your profile".
- [x] "Re-verified → back to active" action for programs in `needs_reverification`. (done 2026-12-26, branch
  `feat/admin-list-paging`) `POST /admin/programs/:id/reactivate { note }`; the program page shows the notice and the form
  while flagged; audit + verification log entry with the note. e2e in `verification.e2e-spec.ts`.
- [ ] Per-section hashing for noisy source pages.
- [x] Dashboard summary (matches, roadmap progress, at-risk tasks) — built 2026-12-17 (`feat/student-journey-ux`); this line was stale.
- [ ] Narrow agent that **drafts** requirement rules from text for admin approval (never decides verdicts).
- [ ] Match history snapshots (only if analytics need it).

## P3 — should-have features (PDF), after launch basics
Scholarship finder · application tracker · grounded copilot (pgvector, citations required) ·
CV / motivation-letter assistant · notifications · counselor/org dashboard (post-MVP).
Check the PDF's do-not-build list before starting any of these.
