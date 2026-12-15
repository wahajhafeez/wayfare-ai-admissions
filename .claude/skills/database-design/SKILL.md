---
name: database-design
description: PostgreSQL + pgvector + Drizzle conventions for Wayfare — naming, keys, sourcing columns on fact-bearing tables, migrations, indexes and query patterns. Use when creating or changing tables, writing migrations, or writing non-trivial queries.
---

# Database design — Wayfare

Read `docs/DATABASE_SCHEMA.md` (current + planned schema) before changing anything.

## Conventions
- Tables `snake_case` plural (`programs`, `roadmap_tasks`); columns `snake_case`.
- PK: `id uuid primary key` — UUID v7 generated in the app (time-ordered, index-friendly).
- Every table: `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
  (updated in the repository layer).
- FK columns `<entity>_id`, always with an index. `on delete restrict` for catalog/facts,
  `cascade` only for rows wholly owned by a parent (e.g. `document_extractions` → `documents`).
- Enums: Postgres enums for stable sets (role, degree_level, verdict, confidence, source_type).
- Money: `*_amount_minor integer` + `*_currency char(3)`. Never floats.
- `jsonb` only for genuinely variable data, always with a zod schema in code, never for fields you filter on.
- Soft delete (`deleted_at`) only where audit requires it (documents, users). Catalog facts are
  retired via `status`, not deleted.

## Fact-bearing tables (product rule #2)
`programs`, `requirements`, `language_requirements`, `scholarships`, `deadlines`,
`application_portals`, `attestation_steps` all have:
```sql
source_id uuid not null references sources(id) on delete restrict
```
Freshness lives on `sources` (`last_verified_at`, `next_verification_due`, `confidence`,
`effective_date`). Conflicts live in `fact_conflicts`; reads must left-join open conflicts so the
API can return `hasConflict`. Change history lives in `verification_logs` (append-only).

## Migrations (drizzle-kit)
- Schema files: `backend/src/database/schema/<domain>.ts`; one migration per ticket, named
  `NNNN_<ticket>_<summary>`.
- Forward-only. Never edit an applied migration — write a new one.
- `create extension if not exists vector;` lives in the first migration.
- Destructive changes use expand → migrate → contract across separate deploys.
- Seed data (Germany + Netherlands catalog) is loaded via admin tooling or a seed script that
  **also creates the Source rows** — never facts without sources.

## Indexes
- Every FK. Composite indexes matching real filters (e.g. `programs (country_id, degree_level, language_of_instruction)`).
- `sources (next_verification_due)` for the re-verification scheduler.
- Partial index on `fact_conflicts (entity_type, entity_id) where status = 'open'`.
- pgvector: `hnsw (embedding vector_cosine_ops)` only once there's a retrieval use case with data.

## Query patterns
- All queries in repositories. Use Drizzle's query builder; raw `sql` only with parameters.
- Transactions for multi-row writes (fact + verification_log; payment + entitlement).
- Scope student data by owner in the query itself, not after fetching.
- `explain analyze` any query on a list endpoint before merge once data exists.
