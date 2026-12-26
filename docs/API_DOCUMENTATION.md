# Wayfare — API Documentation

Base URL: `http://localhost:4000/api/v1` (local). All routes are versioned under `/api/v1`.

## Conventions

- **Format:** JSON (`application/json`), UTF-8. Timestamps ISO-8601 UTC. Money `{ amountMinor, currency }`.
- **Naming:** plural nouns, kebab-case paths, camelCase JSON fields.
- **Auth:** `Authorization: Bearer <session token>` (ADR-006). Every route requires it unless
  marked public. The API is called server-to-server by the Next.js app, never by browsers (no CORS).
- **Client IP:** the BFF forwards `X-Forwarded-For`; the API trusts it only for `TRUST_PROXY_HOPS` hops.
- **Request ID:** every response carries `x-request-id` (an upstream well-formed one is reused).
- **Authorization:** role guard + ownership. Resources the caller may not see return `404`.
- **Validation:** request bodies/queries parsed with `@wayfare/shared` zod schemas.
- **Pagination:** `?cursor=<opaque>&limit=<1..100>` (default 50) → `{ data: [...], nextCursor: string | null }` (`pageSchema` in `@wayfare/shared`). Newest first; the cursor is the last id of the page (UUID v7).
- **Idempotency:** `Idempotency-Key` header required on payment creation and expensive enqueues.
- **Async work:** returns `202 Accepted` with a status resource URL; clients poll or revalidate.

### Error envelope
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request body is invalid",
    "details": [{ "path": ["gradeValue"], "message": "Expected number" }],
    "requestId": "01J…"
  }
}
```
Codes (`ERROR_CODES` in `@wayfare/shared`): `VALIDATION_FAILED` (400), `UNAUTHENTICATED` (401),
`INVALID_CREDENTIALS` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `EMAIL_TAKEN` (409),
`CONFLICT` (409), `LIMIT_REACHED` (409), `UPLOAD_INCOMPLETE` (409), `UNSUPPORTED_FILE` (422),
`RATE_LIMITED` (429), `INTERNAL` (500).

### Source block (every fact-bearing payload — product rule #2)
```json
"source": {
  "url": "https://…",
  "type": "official_university",
  "lastVerifiedAt": "2026-10-01T00:00:00Z",
  "nextVerificationDue": "2026-11-01T00:00:00Z",
  "confidence": "high",
  "isStale": false,
  "hasConflict": false
}
```

### Match verdicts (product rule #1)
`"verdict": "meets" | "does_not_meet" | "uncertain"` + `"reason": string`. No numeric probability,
score or percentage fields exist in any match response.

## Implemented endpoints

### `GET /health`
Liveness check. Public. Doesn't touch the database.
```json
200 { "status": "ok" }
```

### `GET /health/ready`
Readiness check: can this instance reach the database? Public. `reason` is included only outside production.
```json
200 { "status": "ok", "database": "ok" }
503 { "status": "error", "database": "unreachable", "reason": "ECONNREFUSED" }
```

### `POST /auth/sign-up` — public, rate-limited (T1)
Body: `signUpRequestSchema` — `{ fullName, email, password }`. Email is trimmed and lowercased;
password 10–128 chars. Role is always `student` (any `role` in the body is ignored).
```json
201 {
  "user": { "id": "0190…", "email": "bilal@example.com", "fullName": "Bilal Raza", "role": "student", "createdAt": "2026-11-04T…Z" },
  "session": { "token": "<43-char opaque token>", "expiresAt": "2026-12-04T…Z" }
}
```
Errors: `400 VALIDATION_FAILED` (with `details[]` of `{ path, message }`), `409 EMAIL_TAKEN`, `429 RATE_LIMITED`.

### `POST /auth/sign-in` — public, rate-limited (T1)
Body: `signInRequestSchema` — `{ email, password }`. Response `200` with the same shape as sign-up
(`authSessionResponseSchema`). Wrong password and unknown email both return
`401 INVALID_CREDENTIALS` with the same message and comparable timing. `429 RATE_LIMITED` from the per-address
throttle **or** from the lockout: the 10th attempt for one email within 15 minutes of the first, with no success in
between (account or not), locks that email for 15 minutes, the right password included; attempts are reserved before the
password is checked, so parallel requests cannot exceed the 10. The response carries `Retry-After` and
`details.retryAfterSeconds`.

Every authenticated route also counts against a per-user budget (`USER_RATE_LIMIT_PER_MINUTE`, default 300 per minute,
`429 RATE_LIMITED` beyond it) on top of any route-specific limit.

### `POST /auth/sign-out` — authenticated (T1)
Revokes the current session. `204`, no body. `401 UNAUTHENTICATED` if the token is missing/invalid.

### `GET /auth/me` — authenticated (T1)
`200 { "user": PublicUser }` (`meResponseSchema`). `401 UNAUTHENTICATED` if missing, expired,
revoked, or the user is deleted.

### Profiles — `student` role only (T2)
All routes act on the caller's own profile; there is no way to address another user's. Records
outside the caller's profile return `404 NOT_FOUND`. Other roles get `403 FORBIDDEN`.

| Method & path | Body (shared schema) | Response |
|---|---|---|
| `GET /profiles/me` | — | `200 ProfileResponse` |
| `PUT /profiles/me` | `profilePlansInputSchema` `{ targetDegreeLevel, destinationCountries[1..5], targetIntakeYear, targetIntakeSeason }` | `200 ProfileResponse` |
| `POST /profiles/me/education-records` | `educationRecordInputSchema` | `201 EducationRecord` · `409 LIMIT_REACHED` (10) |
| `PUT /profiles/me/education-records/:id` | `educationRecordInputSchema` (full replace) | `200 EducationRecord` · `404` |
| `DELETE /profiles/me/education-records/:id` | — | `204` · `404` |
| `POST /profiles/me/test-scores` | `testScoreInputSchema` | `201 TestScore` · `409 LIMIT_REACHED` (5) |
| `PUT /profiles/me/test-scores/:id` | `testScoreInputSchema` | `200 TestScore` · `404` |
| `DELETE /profiles/me/test-scores/:id` | — | `204` · `404` |

`:id` must be a UUID (`400` otherwise). Before anything is saved, `GET` returns an empty profile
(`nationality: "PK"`, nulls) at 0%.

`ProfileResponse`:
```json
{
  "profile": { "nationality": "PK", "targetDegreeLevel": "master", "destinationCountries": ["DE", "NL"], "targetIntakeYear": 2027, "targetIntakeSeason": "autumn" },
  "educationRecords": [{ "id": "…", "level": "bachelor", "status": "completed", "institution": "…", "awardingBody": "…",
    "fieldOfStudy": "Computer Science", "durationYears": 4, "gradingScheme": "cgpa", "gradeValue": 3.21, "gradeScale": 4,
    "division": null, "subjects": [], "completionYear": 2022, "completionMonth": 6 }],
  "testScores": [{ "id": "…", "test": "ielts_academic", "status": "taken", "overall": 6.5, "subscores": { "writing": 6 }, "testDate": "2026-09-01" }],
  "completeness": { "percent": 60, "items": [{ "key": "plans", "done": true }, { "key": "secondary_education", "done": false }] }
}
```
Grades are stored and returned exactly as entered; the input schema normalizes away fields that
don't belong to the chosen scheme (e.g. percentage forces `gradeScale: 100`).

**Completeness** (`items[].key`): `plans`, `secondary_education` (matric / O levels),
`higher_secondary_education` (HSSC / A levels / diploma), `prerequisite_degree` (only for master →
bachelor, PhD → master), `english_test` (taken or booked). `percent` is the share of applicable
items done — a profile checklist, never an admission estimate. Documents join the checklist in T3.

### Documents — `student` role only (T3)
File bytes go **browser → bucket** on a short-lived signed URL; they never pass through the API or
Next.js. The API then verifies what actually arrived.

| Method & path | Body / response |
|---|---|
| `POST /documents` | Body `createUploadRequestSchema` `{ type, fileName, contentType, sizeBytes, educationRecordId?, testScoreId? }` → `201 { document, upload: { url, method: "PUT", headers, expiresAt } }` (URL valid 10 min). `400` disallowed type/size or a link on the wrong document type · `404` linked qualification/test not the caller's · `409 LIMIT_REACHED` (30) |
| `POST /documents/:id/complete` | → `200 DocumentDto` (`status: "uploaded"`). Idempotent. `409 UPLOAD_INCOMPLETE` nothing in storage yet · `422 UNSUPPORTED_FILE` size differs from declared, or magic bytes aren't PDF/JPEG/PNG (object deleted, status `rejected`) |
| `GET /documents` | → `200 { documents: DocumentDto[] }` — uploaded and later only, newest first |
| `GET /documents/:id` | → `200 DocumentDto` |
| `GET /documents/:id/download-url` | → `200 { url, expiresAt }` — signed GET valid 5 min, always `Content-Disposition: attachment`. Audited |
| `DELETE /documents/:id` | → `204`. Removes the stored object immediately; row soft-deleted. Audited |

Upload sequence:
1. `POST /documents` → signed `PUT` URL and the exact headers to send (`content-type`; `content-length` is signed too).
2. Client `PUT`s the bytes to `upload.url` with `upload.headers`.
3. `POST /documents/:id/complete` → API checks the object exists, size matches, and the **magic bytes**
   are PDF/JPEG/PNG; stores `sha256` and the detected content type (not the browser's label).

Other students' documents always return `404`. Audit actions: `document.upload_started`,
`document.uploaded`, `document.rejected`, `document.downloaded`, `document.deleted`.

Completeness gains `academic_documents` (every qualification has a linked transcript/certificate),
`english_test_report` (only once a test is taken) and `passport_document`.

### Document analysis — `student` role only (T4)
| Method & path | Body / response |
|---|---|
| `POST /documents/:id/analyze` | Body `analyzeDocumentRequestSchema` `{ consent: true }` → `202 { document }` (`status: "processing"`). Idempotent while queued. `400` without consent · `404` not the caller's / not uploaded yet · `422 UNSUPPORTED_FILE` type isn't read automatically (CV, letters, other) · `429 RATE_LIMITED` over 20 per 24 h |
| `GET /documents/:id/extraction` | → `200 ExtractionDto` (`extractionSchema`): `{ detectedType, typeMatches, fields[{ key, value, confidence, evidence, confirmedByStudent }], overallConfidence, needsReview, model, promptVersion, reviewedAt }` · `404` no reading yet |
| `PATCH /documents/:id/extraction` | Body `reviewExtractionRequestSchema` `{ fields: [{ key, value | null }] }` → `200 ExtractionDto`. Confirmed/corrected fields become `high` + `confirmedByStudent`; document moves to `extracted` when nothing low is left (a type mismatch stays `needs_review`). `400` unknown key |
| `GET /documents/:id/extraction/profile-changes` | → `profileSuggestionsSchema` `{ target, linkedId, changes[{ sourceKey, field, label, current, proposed, confidence, confirmedByStudent }], skipped[{ sourceKey, reason }] }` — what the reading would change on the linked qualification/test. `404` before there is a reading |
| `POST /documents/:id/extraction/apply` | Body `{ sourceKeys[] }` → `200 { applied, suggestions, extraction }`. Copies the chosen values through the profile schema and marks them confirmed. `409 CONFLICT` not linked · `400 VALIDATION_FAILED` (key with nothing to copy, or a set the profile rejects — `details[]` by profile field) |

Flow: analyze → `document.analyze` job → worker scans the file (D9), runs the Document Analysis Agent, stores the
reading → status `extracted` or `needs_review` (`failed` if the model output never validates or the provider stays
down). Values are as printed on the document — never converted, never a score. Clients poll `GET /documents/:id`.

### Catalog admin — `platform_admin` only (T5)
Every list is paged (`pageSchema(…)`); every fact-bearing item embeds `source` (`sourceRefSchema`: `id, url, title, type,
confidence, status, lastVerifiedAt, nextVerificationDue, isStale, hasConflict`). `isStale` = past `nextVerificationDue` or
the source isn't `active`. `hasConflict` is `true` when the fact has an open conflict (T6). Nothing is deleted:
sources and programs are retired via `status`, program facts via `DELETE` (sets `retired_at`). Every write is audited
(`source.created`, `program.updated`, `deadline.retired`, …) and, for sources and facts, also appended to `verification_logs` in the same transaction (T6). Students get `403`; their catalog reads arrive with T7.

| Method & path | Body / response |
|---|---|
| `GET /admin/sources?status=&stale=true\|false&cursor=&limit=` | → page of `sourceSchema` |
| `GET /admin/sources/:id` | → `sourceSchema` · `404` |
| `POST /admin/sources` · `PUT /admin/sources/:id` | Body `sourceInputSchema` `{ url (https), type, publisher, title, confidence, lastVerifiedOn, nextVerificationDue, effectiveDate?, status? }` → `201/200 sourceSchema`. `400` http link, verified date in the future, due date not after it · `409 CONFLICT` a source with that link exists (details `url`) |
| `GET /admin/countries` | → `countrySchema[]` (seeded: DE, NL — decision D7) |
| `GET /admin/application-portals` | → `portalSchema[]` (small set, not paged) |
| `POST /admin/application-portals` · `PUT …/:id` | Body `portalInputSchema` `{ name, type, url, instructions?, sourceId }` → `portalSchema` · `409` duplicate name |
| `GET /admin/universities?country=&cursor=&limit=` | → page of `universitySchema` (`country`, `defaultPortal`, `programCount`) |
| `GET /admin/universities/:id` | → `universitySchema` |
| `POST /admin/universities` · `PUT …/:id` | Body `universityInputSchema` `{ countryCode, name, city, websiteUrl?, defaultPortalId? }` · `409` same name in that country · `400 defaultPortalId` unknown portal |
| `GET /admin/programs?country=&universityId=&status=&cursor=&limit=` | → page of `programSummarySchema` |
| `GET /admin/programs/:id` | → `programDetailSchema` with live `requirements`, `languageRequirements`, `deadlines` (retired ones are hidden) |
| `POST /admin/programs` | Body `programInputSchema` → `201 programDetailSchema`. Tuition in integer minor units: `0` = no tuition, `null` = not stated; a positive amount needs `tuitionCurrency` and `tuitionPeriod` |
| `PUT /admin/programs/:id` | Body `programUpdateSchema` (input + `status: active \| needs_reverification \| retired`) |
| `POST /admin/programs/:id/reactivate` | Body `reactivateProgramInputSchema` `{ note }` (required, 3–1000). Only from `needs_reverification` → `active`, and only once every source the program cites (its own and its live facts') is `active` and not stale; 409 otherwise, with `details.sources` naming the blocking ones. Conditional update (no double log under two admins). Writes `program.reactivated` to the audit log and a `verified` entry with the note to the verification log |
| `POST /admin/programs/:id/requirements` · `PUT …/:factId` · `DELETE …/:factId` | Body `requirementInputSchema` `{ kind, description, isMandatory, sourceId }`. `rule` (typed predicate) is added by T7 (D8) |
| `POST /admin/programs/:id/language-requirements` · `PUT` · `DELETE` | Body `languageRequirementInputSchema` `{ test, minOverall, minSubscores?, waiverConditions?, sourceId }` — minimums checked against the test's own band |
| `POST /admin/programs/:id/deadlines` · `PUT` · `DELETE` | Body `deadlineInputSchema` `{ kind, intakeSeason, intakeYear, dueOn, appliesTo?, timezone (IANA), sourceId }` |

Citing a source: `400 VALIDATION_FAILED` with details `[{ path: ["sourceId"] }]` when the source doesn't exist or is
`retired`. `DELETE` of an already-retired fact → `404`.

### Verification — `platform_admin` only (T6)
| Method & path | Body / response |
|---|---|
| `GET /admin/verification-queue` | → `verificationQueueSchema` `{ changed, unreachable, due, conflicts }` — sources with `change_detected` / `unreachable` status, active sources past their date, open conflicts |
| `POST /admin/sources/:id/verify` | Body `verifySourceInputSchema` `{ nextVerificationDue (after today), note? }` → `200 sourceSchema`. An admin re-checked the page by hand: status `active`, failures reset, content hash cleared (next automatic check records a new baseline). `422` retired source |
| `GET /admin/sources/:id/logs` | → `verificationLogSchema[]` (newest first, max 100): the source's own entries and every fact entry citing it — `{ entityType, entityId, action, previousValue, newValue, actorType: user \| job, note }` |
| `POST /admin/conflicts` | Body `conflictInputSchema` `{ entityType (portal/program/requirement/language_requirement/deadline), entityId, field, sourceAId, valueA, sourceBId, valueB, note? }` → `201 conflictSchema`. `400` same source twice · `404` fact not found. **Never changes the fact** |
| `GET /admin/conflicts?status=open\|resolved&programId=` | → `conflictSchema[]` |
| `POST /admin/conflicts/:id/resolve` | Body `resolveConflictInputSchema` `{ resolutionNote }` (required) → `200 conflictSchema`. `409` already resolved. Doesn't change the fact either: fix the fact with its own edit first |

Jobs (worker): `source.reverify-scan` (cron `17 */6 * * *`) enqueues `source.reverify` for active sources due within 2 days.
Each check fetches the page (robots.txt respected, 20 s timeout, 5 MB cap) and hashes its visible text: first time →
`baseline_recorded`; unchanged → dates move forward by the same window; changed → source `change_detected` and every
active program citing it → `needs_reverification` (facts untouched); 3 consecutive failures or a robots.txt block →
`unreachable`.

### Matching — `student` role only (T7)
| Method & path | Response | Notes |
|---|---|---|
| `GET /matches` | `matchesResponseSchema` | `{ profileReady, missing[], matches[] }`; each match has `bucket`, `counts`, `nextDeadline`, `otherDeadlines` (other upcoming deadlines for the intake), `shortlisted` — **no score** |
| `GET /matches/:programId` | `matchDetailSchema` | Every check: `{ key, label, verdict, reason, isMandatory, source }`. 404 if not a candidate |
| `PUT /matches/:programId/shortlist` · `DELETE …` | 204 | Shortlist drives the roadmap |

### Roadmap & tasks — `student` role only (T8, T9)
| Method & path | Response | Notes |
|---|---|---|
| `GET /roadmap` | `roadmapResponseSchema` | `{ roadmap | null, hasAssessment }`. Checked against today's facts on every read: `roadmap.isOutdated`,
  `task.changedSincePlan`, and `task.source` carries the fact's own `isStale` / `hasConflict` |
| `POST /roadmap` | 200 `roadmapSchema` | Builds/rebuilds from shortlist. 402 `PAYMENT_REQUIRED` without assessment; 422 with empty shortlist |
| `PATCH /roadmap/tasks/:id` | `roadmapTaskSchema` | Body `updateTaskInputSchema`; 404 for someone else's task |

### Attestation admin — `platform_admin` only (T8)
`GET|POST /admin/attestation-steps`, `PUT /admin/attestation-steps/:id` (`attestationStepInputSchema`, source must be
citable; writes verification log + audit). `GET|POST /admin/attestation-rules`, `PUT /admin/attestation-rules/:id`
(`attestationRuleInputSchema`; step and dependencies must exist; a step can't depend on itself).

### Billing — `student` role only (T10)
| Method & path | Response | Notes |
|---|---|---|
| `GET /billing/assessment` | `assessmentStatusSchema` | price, hasAssessment, testMode, pendingPayment, includes |
| `POST /billing/assessment/checkout` | 201 `paymentSchema` | **`Idempotency-Key` header required** (8–200 chars, else 400). Same key → same payment. 409 if already owned |
| `POST /billing/assessment/test-payments/:id/complete` | 200 `paymentSchema` | Test provider only; 404 otherwise or for someone else's payment |

### Role-gated routes
Use `@Roles('platform_admin')`; callers without the role get `403 FORBIDDEN`. Web pages that are
role-gated render a 404 instead, so students don't learn admin pages exist.

## Planned endpoints (by ticket — finalize when implemented)

| Ticket | Method & path | Role | Purpose |
|---|---|---|---|
| T1b | `POST /auth/verify-email` · `POST /auth/password-reset` (+ confirm) | public | After email provider (D6) is chosen |
| Phase 2 | `POST /billing/webhook/:provider` | provider | Real payment provider (D4), signed webhook → same `markPaid` path |

When an endpoint ships, move it to "Implemented" with request/response schemas (name the shared
zod schema), status codes and an example.
