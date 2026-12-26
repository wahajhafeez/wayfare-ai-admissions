# Wayfare — Database Schema

Status: **T1–T6 implemented (7 migrations, 2026-11-25); everything under "Planned" is not built yet.** Tables are created ticket by ticket; move each from
"Planned" to "Implemented" (with its migration name) as it lands. Conventions: skill `database-design`.

- Engine: PostgreSQL 17 + `vector` extension. ORM: Drizzle; migrations in `backend/src/database/migrations/`.
- Every table has `id uuid pk` (UUID v7), `created_at`, `updated_at` (`timestamptz`).
- 🔗 = fact-bearing: `source_id uuid not null → sources(id)` (product rule #2).
- ⊕ = proposed addition not named in the PDF's simplified data model (§12) — confirm when ticketed.

## Implemented

Migrations: `0000_enable_pgvector` (extension only), `0001_t01_auth`, `0002_t02_profile`, `0003_t03_documents`, `0004_t04_document_analysis`, `0005_t05_catalog`, `0006_t06_verification`.
pg-boss keeps its queue tables in its own `pgboss` schema (created by pg-boss on start, not by these migrations).
Run with `pnpm run db:migrate`; generate with `pnpm --filter @wayfare/backend run db:generate --name <ticket>_<summary>`.

### `users` (T1)
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | UUID v7, app-generated |
| `email` | text not null | normalized (trim + lowercase) by the shared schema; unique `users_email_key` |
| `full_name` | text not null | |
| `password_hash` | text not null | argon2id; never leaves the API (`toPublicUser`) |
| `role` | `user_role` enum not null default `student` | `student`, `counselor`, `org_admin`, `platform_admin` |
| `email_verified_at` | timestamptz | set by email verification (deferred until D6) |
| `created_at`, `updated_at` | timestamptz not null | |
| `deleted_at` | timestamptz | soft delete; deleted users can't sign in and their sessions stop working |

### `sessions` (T1)
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid → `users.id` on delete cascade | indexed |
| `token_hash` | text not null | SHA-256 of the bearer token; unique |
| `expires_at` | timestamptz not null | absolute expiry (`SESSION_TTL_DAYS`, default 30); indexed |
| `ip`, `user_agent` | text | for the user's future "active sessions" view and audits |
| `created_at` | timestamptz | |

Expired rows for a user are deleted on their next sign-in; a periodic cleanup job comes with the queue (T4).

### `sign_in_failures` (migration 0009, 2026-12-26)
| Column | Type | Notes |
|---|---|---|
| `email` | text PK | normalized email, whether or not a user exists for it |
| `failures` | int not null default 0 | attempts since the last success, inside the current 15-minute window (reserved before the password check) |
| `first_failed_at`, `last_failed_at` | timestamptz not null | `last_failed_at` indexed (cleanup) |
| `locked_until` | timestamptz | set at the 10th failure; sign-in answers 429 until then |

Deleted on a successful sign-in; rows idle for an hour are purged by the cleanup job. Policy lives in
`AuthService` (`LOCKOUT`), not in SQL.

### `audit_logs` (T1) — append-only, no `updated_at`
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `actor_user_id` | uuid → `users.id` on delete set null | indexed |
| `action` | text not null | e.g. `auth.sign_up`, `auth.sign_in`, `auth.sign_in_failed`, `auth.sign_out`, `user.role_granted` |
| `entity_type`, `entity_id` | text, uuid | indexed together |
| `metadata` | jsonb not null default `{}` | never secrets, tokens or document contents |
| `ip`, `request_id` | text | |
| `created_at` | timestamptz | indexed |

Production hardening (deploy-time): revoke `UPDATE`/`DELETE` on `audit_logs` from the app's DB role.

### `profiles` (T2) — one per student, created lazily on first save
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid → `users.id` on delete cascade | unique `profiles_user_id_key` |
| `nationality` | char(2) not null default `PK` | MVP supports Pakistani applicants only |
| `target_degree_level` | `degree_level` enum | `bachelor`, `master`, `phd` |
| `destination_countries` | text[] not null default `{}` | ISO 3166-1 alpha-2 from `DESTINATION_COUNTRIES`; joins to `countries.iso2` once T5 lands. Only DE/NL have verified data; others are demand signal |
| `target_intake_year` | smallint | validated: this year … +4 |
| `target_intake_season` | `intake_season` enum | `spring`, `autumn` |
| `created_at`, `updated_at` | timestamptz | |

### `education_records` (T2) — grades exactly as stated on documents (ADR-008)
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `profile_id` | uuid → `profiles.id` on delete cascade | indexed |
| `level` | `education_level` enum | `matric`, `o_level`, `hssc`, `a_level`, `diploma`, `bachelor`, `master`, `phd` |
| `status` | `education_status` enum | `completed`, `in_progress` (then year = expected) |
| `institution` | text not null | school / college / university |
| `awarding_body` | text not null | board or degree-awarding body, free text (normalized later for attestation rules, T8) |
| `field_of_study` | text | e.g. Pre-Engineering, Computer Science |
| `duration_years` | smallint | only for diploma/bachelor/master (2-year BA/BSc vs 4-year BS) |
| `grading_scheme` | `grading_scheme` enum | `cgpa`, `percentage`, `marks`, `division`, `letter_grades` |
| `grade_value`, `grade_scale` | numeric(9,2) | cgpa: value/scale · percentage: value/100 · marks: obtained/total · null otherwise |
| `division` | `division` enum | only for `division` scheme |
| `subjects` | jsonb not null default `[]` | `[{ name, grade? }]` (zod `subjectSchema`); required with grades for `letter_grades` |
| `completion_year` | smallint not null | |
| `completion_month` | smallint | 1–12 |

Checks: `education_records_grade_within_scale` (value ≤ scale), `education_records_completion_month_range`.
Limit: 10 per profile (API, `LIMIT_REACHED`).

### `test_scores` (T2) — English tests
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `profile_id` | uuid → `profiles.id` on delete cascade | indexed |
| `test` | `english_test` enum | `ielts_academic`, `toefl_ibt`, `pte_academic`, `duolingo` |
| `status` | `test_status` enum | `taken`, `booked`, `planned` |
| `overall` | numeric(5,1) | only when taken; validated per test format (`TEST_SCORE_RULES`) |
| `subscores` | jsonb | `{ listening?, reading?, writing?, speaking? }` for IELTS/TOEFL/PTE |
| `test_date` | date | required when taken or booked |

Check: `test_scores_overall_only_when_taken`. Limit: 5 per profile.

### `documents` (T3) — metadata only; bytes live in the private bucket
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `profile_id` | uuid → `profiles.id` on delete cascade | indexed |
| `type` | `document_type` enum | `transcript`, `degree_certificate`, `provisional_certificate`, `english_test_report`, `passport`, `cv`, `recommendation_letter`, `other` |
| `status` | `document_status` enum default `pending_upload` | `pending_upload` → `uploaded` \| `rejected`; `processing`, `extracted`, `needs_review`, `failed` reserved for T4 |
| `education_record_id` | uuid → `education_records.id` on delete set null | only for transcript / certificate / provisional; indexed |
| `test_score_id` | uuid → `test_scores.id` on delete set null | only for `english_test_report`; indexed |
| `original_file_name` | text not null | display name, path stripped; never used in the storage key |
| `content_type` | text not null | `application/pdf` \| `image/jpeg` \| `image/png` — **set from the file's magic bytes** on completion |
| `size_bytes` | integer not null | ≤ 10 MB; signed into the upload URL and re-checked on completion |
| `storage_key` | text not null unique | server-generated `documents/<profileId>/<documentId>` |
| `sha256` | text | of the stored bytes, set on completion |
| `rejection_reason` | text | why completion refused the file |
| `uploaded_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | |
| `deleted_at` | timestamptz | soft delete for the audit trail; the stored object is removed immediately |

Limit: 30 active (not deleted/rejected) per profile. Uploads left `pending_upload` for over an hour
are discarded (row soft-deleted, object removed) when the student starts the next upload.

### `documents` additions (T4)
`analysis_consented_at timestamptz` — when the student agreed to send the document to the AI reader; null = never.
`status` now also uses `processing` → `extracted` | `needs_review` | `failed`.

### `document_extractions` (T4) — one row per analysis run; the newest is current
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `document_id` | uuid → `documents.id` on delete cascade | index with `created_at` |
| `agent_name`, `prompt_version`, `model` | text not null | traceability of every reading |
| `detected_type` | text not null | what the agent thinks the document is (`other` allowed); mismatch → review |
| `fields` | jsonb not null | `ExtractedField[]` (`@wayfare/shared`): `{ key, value (as printed or null), confidence, evidence, confirmedByStudent }` |
| `overall_confidence` | `confidence` enum (`high`,`medium`,`low`) | `low` whenever review is needed |
| `needs_review` | boolean not null | any low field or a type mismatch |
| `input_tokens`, `output_tokens`, `latency_ms` | integer | cost and speed monitoring |
| `reviewed_by_user_id` | uuid → `users.id` on delete set null | indexed |
| `reviewed_at` | timestamptz | last student confirmation/correction |
| `created_at`, `updated_at` | timestamptz | |

### `sources` (T5 table; workflow in T6) — one row per official page
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `source_url` | text not null | unique `sources_source_url_key`; check `like 'https://%'` |
| `source_type` | `source_type` enum, highest priority first | `official_university`, `official_government`, `official_portal`, `official_scholarship`, `embassy`, `institutional`, `secondary` (PDF §13) |
| `publisher`, `title` | text not null | |
| `confidence` | `confidence` enum | shared with `document_extractions` |
| `status` | `source_status` enum default `active` | `active`, `change_detected`, `unreachable`, `retired`; retired sources can't be cited by new facts |
| `last_verified_at` | timestamptz not null | the day an admin checked the page (midnight UTC) |
| `next_verification_due` | timestamptz not null | indexed (re-verification scheduler, T6); check `> last_verified_at`. Past due → `isStale` |
| `effective_date` | date | when the page says the information takes effect |
| `content_hash` | text | hash of the page's visible text, recorded by re-verification; null = take a new baseline (cleared on manual verify or a new URL) |
| `last_checked_at` | timestamptz | last automatic check (T6) |
| `check_failures` | smallint not null default 0 | consecutive failed automatic checks; 3 → `unreachable` |
| `verified_by_user_id` | uuid → `users.id` on delete set null | indexed |
| `created_at`, `updated_at` | timestamptz | |

### Catalog (T5) — 🔗 = `source_id uuid not null → sources(id) on delete restrict`, indexed
| Table | Columns | Notes |
|---|---|---|
| `countries` | `iso2` char(2) unique, `name`, `is_active_destination` | reference data, not sourced. Seeded by the migration: DE, NL (D7) |
| `application_portals` 🔗 | `name` (unique), `type` `portal_type` (`uni_assist`,`studielink`,`campus_france`,`direct`), `url`, `instructions` | |
| `universities` | `country_id` → countries (restrict), `name`, `city`, `website_url`, `default_portal_id` → application_portals (restrict) | unique (`country_id`, `name`) |
| `programs` 🔗 | `university_id` → universities (restrict), `name`, `degree_level`, `field`, `languages_of_instruction` `instruction_language[]` (`en`,`de`,`nl`; not empty), `duration_months`, `ects`, `tuition_amount_minor` int (≥ 0; 0 = none, null = not stated), `tuition_currency` char(3), `tuition_period` (`semester`,`year`,`total`), `tuition_applies_to`, `intake_seasons` `intake_season[]` (not empty), `portal_id` → application_portals, `program_url`, `status` `program_status` (`active`,`needs_reverification`,`retired`) | index (`status`, `degree_level`). Retired, never deleted |
| `requirements` 🔗 | `program_id` → programs (restrict), `kind` `requirement_kind`, `description` (as the source states it), `rule` jsonb (null until T7/D8), `is_mandatory`, `retired_at` | retired rows hidden from reads |
| `language_requirements` 🔗 | `program_id`, `test` `english_test`, `min_overall` numeric(5,1) ≥ 0, `min_subscores` jsonb (`Partial<Record<SubscoreKey, number>>`), `waiver_conditions`, `retired_at` | |
| ⊕ `deadlines` 🔗 | `program_id`, `kind` `deadline_kind`, `intake_season`, `intake_year`, `due_on` date, `applies_to`, `timezone` (IANA, as the source states it), `retired_at` | index (`program_id`, `due_on`); `scholarship_id` added with scholarships |

### `verification_logs` (T6) — append-only (a trigger rejects UPDATE and DELETE)
| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `source_id` | uuid → `sources.id` (restrict) | the source the entry is about or cites; index with `created_at` |
| `entity_type` | `fact_entity_type` enum | `source`, `application_portal`, `program`, `requirement`, `language_requirement`, `deadline` |
| `entity_id` | uuid not null | index (`entity_type`, `entity_id`, `created_at`) |
| `action` | `verification_action` enum | `created`, `updated`, `retired`, `verified`, ⊕ `baseline_recorded`, `change_detected`, ⊕ `check_failed`, ⊕ `unreachable`, `conflict_flagged`, `conflict_resolved` |
| `previous_value`, `new_value` | jsonb | row snapshots (or the changed fields) |
| `actor_type` | `verification_actor_type` (`user`, `job`) | |
| `actor_user_id` | uuid → `users.id` on delete set null | indexed |
| `note` | text | why, in plain words |
| `created_at` | timestamptz | no `updated_at` by design |

### ⊕ `fact_conflicts` (T6)
| Column | Type | Notes |
|---|---|---|
| `entity_type`, `entity_id` | `fact_entity_type`, uuid | check `entity_type <> 'source'`; partial index (`entity_type`, `entity_id`) where `status = 'open'` |
| `program_id` | uuid → `programs.id` (restrict) | the program the fact belongs to (null for portals), for navigation |
| `field` | text not null | what disagrees |
| `source_a_id`, `source_b_id` | uuid → `sources.id` (restrict) | check `source_a_id <> source_b_id` |
| `value_a`, `value_b` | text not null | as each source states it |
| `status` | `conflict_status` (`open`, `resolved`) | check: resolved ⇒ `resolution_note` and `resolved_at` set |
| `note`, `flagged_by_user_id`, `resolved_by_user_id`, `resolution_note`, `resolved_at` | | user FKs on delete set null, indexed |
| `created_at`, `updated_at` | timestamptz | |

### T7–T10 additions (migrations `0007_t07_matching`, `0008_t08_t10_roadmap_billing`)
| Table | Key columns | Notes |
|---|---|---|
| `requirements.rule` | jsonb, nullable, zod `requirementRuleSchema` | Null → matcher says "uncertain" |
| `shortlisted_programs` | `profile_id` → profiles (cascade), `program_id` → programs (restrict), unique pair | |
| `attestation_steps` 🔗 | `authority` enum, `title`, `why`, `required_documents` jsonb, `official_url`, `processing_days_min/max`, `fee_note` | Fact-bearing; verification log entity `attestation_step` |
| `attestation_rules` | `step_id` → steps (restrict), `conditions` jsonb, `sequence`, `depends_on_step_ids` uuid[], `active_from`, `active_to` | Retire, never edit a process in place |
| `roadmaps` | `profile_id` unique (cascade), `anchor_deadline`, `generated_at` | |
| `roadmap_tasks` | `roadmap_id` (cascade), `key` (unique per roadmap), `kind`, `title`, `why`, `week_index ≥ 1`, `due_on`, `status` enum, `program_id`, `source_id` nullable, `depends_on_keys` text[], `at_risk` | |
| `payments` | `user_id`, `product`, `provider`, `provider_ref` (unique with provider), `amount_minor`, `currency`, `status`, `idempotency_key` (unique per user), `paid_at` | Money in integer minor units |
| `entitlements` | `user_id` + `product` unique, `payment_id`, `granted_at`, `expires_at` | |

Not built (deliberately): `match_results` / `match_result_items` — matching is computed on read (ADR-017).

## Planned — by domain (PDF §12)

### Student domain
| Table | Key columns | Ticket |
|---|---|---|
| `users`, ⊕ `sessions` | ✅ implemented — see above | T1 |
| `profiles`, `education_records`, ⊕ `test_scores` | ✅ implemented — see above. Completeness is computed on read, not stored | T2 |
| `documents` | ✅ implemented — see above | T3 |
| `document_extractions` | ✅ implemented — see above | T4 |

### Catalog domain
| Table | Key columns | Ticket |
|---|---|---|
| `countries`, `universities`, `programs`, `requirements`, `language_requirements`, `application_portals`, ⊕ `deadlines` | ✅ implemented — see above | T5 |
| `scholarships` 🔗 | `name`, `provider`, `country_ids`, `degree_levels`, `eligibility` jsonb, `coverage`, `status` | Should-have |

### Attestation domain (PDF §7 — rules as data)
| Table | Key columns | Ticket |
|---|---|---|
| ⊕ `attestation_steps` 🔗 | `authority` enum(`university`,`hec`,`ibcc`,`mofa`,`embassy`,`translator`,`notary`), `title`, `why`, `required_documents` jsonb, `official_url`, `processing_estimate_days` int4range, `fee_note`, `version` | T8 (or with checklist work) |
| ⊕ `attestation_rules` | `step_id`, `conditions` jsonb (zod-typed predicate: education level, board, destination, portal, university), `sequence`, `depends_on_step_ids` uuid[], `active_from`, `active_to` | same |

### Verification domain
| Table | Key columns | Ticket |
|---|---|---|
| `sources` | ✅ implemented — see above | T5 / T6 |
| `verification_logs`, ⊕ `fact_conflicts` | ✅ implemented — see above | T6 |
| `audit_logs` | ✅ implemented — see above | T1 |

### Application domain
| Table | Key columns | Ticket |
|---|---|---|
| ⊕ `match_results` | `profile_id`, `program_id`, `bucket` enum(`highly_compatible`,`potentially_compatible`,`not_yet_compatible`), `computed_at`, `ruleset_version`, `is_current` — **no numeric score column** | T7 |
| ⊕ `match_result_items` | `match_result_id`, `requirement_id`, `verdict` enum(`meets`,`does_not_meet`,`uncertain`), `reason`, `evidence` jsonb | T7 |
| `roadmaps` | `profile_id`, `generated_at`, `agent_version`, `status`, `target_intake` | T8 |
| `roadmap_tasks` | `roadmap_id`, `week_index`, `title`, `why`, `due_on`, `status` enum(`todo`,`in_progress`,`done`,`blocked`), `depends_on_task_ids`, `source_id` nullable (required when the task cites a fact), `kind` | T8 / T9 |
| `applications` | `profile_id`, `program_id`, `portal_id`, `status` (manual), `submitted_on`, `result` | Should-have |
| `application_documents` | `application_id`, `document_id`, `status` | Should-have |
| `notifications` | `user_id`, `channel`, `kind`, `payload`, `sent_at`, `read_at` | Should-have |

### Consultant domain (post-MVP; single-org dashboard is could-have)
`organizations`, `consultants` (org membership + role), `organization_students` (linked students).

### Business domain
| Table | Key columns | Ticket |
|---|---|---|
| `payments` | `user_id`, `product` enum(`one_time_assessment`, …), `provider`, `provider_ref` unique, `amount_minor`, `currency`, `status`, `idempotency_key` unique | T10 |
| ⊕ `entitlements` | `user_id`, `product`, `granted_at`, `expires_at`, `payment_id` | T10 |
| `subscriptions` | `user_id`, `plan`, `status`, `current_period_end` | Later |
| `ai_conversations` | `user_id`, `messages` (or child table), `sources_cited` | Should-have (copilot) |

## Integrity rules enforced in the schema
- Fact-bearing tables: `source_id not null`, `on delete restrict`.
- No column anywhere stores an admission/scholarship/visa probability.
- `verification_logs` is insert-only, enforced by a trigger (T6). `audit_logs` is insert-only by convention; revoke update/delete from the app role in production.
- Partial index `fact_conflicts (entity_type, entity_id) where status = 'open'`.
- Index `sources (next_verification_due)`.
