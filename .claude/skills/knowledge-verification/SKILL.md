---
name: knowledge-verification
description: Wayfare's verified knowledge base rules — Source records, freshness and re-verification, conflict flagging, source priority, the admin verification tool, and the data-driven Pakistan attestation rules engine (HEC/IBCC/MOFA). Use when touching catalog facts, sources, re-verification jobs, admin review, or attestation logic.
---

# Knowledge verification & attestation — Wayfare

This is the moat (PDF §4, §7, §13). Getting it wrong is the one thing that kills the product.

## Source model
Every fact-bearing row → `sources` row with `source_url`, `source_type`, `last_verified_at`,
`next_verification_due`, `confidence`, `effective_date`, `content_hash`.

**Source priority** (`source_type`, highest first): 1 official university page · 2 official
government / education-ministry page · 3 official application portal · 4 official scholarship
provider · 5 embassy / immigration site · 6 recognized institutional source · 7 reliable secondary
(only when nothing official exists).

## Freshness
- `isStale = now() > next_verification_due`. Stale facts are still shown, **labelled stale**,
  never presented as current.
- Shortest re-verification intervals for: deadlines, tuition, language requirements, scholarship
  status. Regulatory pages (HEC, IBCC, MOFA) are also high priority.
- Interval config is data (`verification_policies` or constants per fact kind), not scattered literals.

## Re-verification job (`source.reverify`)
1. Scheduler selects sources due soon (`next_verification_due <= now() + window`).
2. Fetch respecting robots.txt/ToS; compute `content_hash` of the relevant extracted section.
3. Unchanged → bump `last_verified_at`, `next_verification_due`; log `verified`.
4. Changed → **do not overwrite facts**. Create a review item for admin, mark affected facts
   `needs_reverification`, log `change_detected`.
5. Fetch failure → log, retry with backoff, escalate to admin after N failures.

## Conflicts
- Two sources disagree on the same field → insert `fact_conflicts` (status `open`) with both values.
- Never auto-pick, even if one source ranks higher. Priority is shown to the admin as a hint only.
- API returns `hasConflict: true`; UI shows **"Conflicting information found — flagged for verification"**.
- Only a `platform_admin` resolves, with a note; resolution writes `verification_logs` + `audit_logs`.

## Admin verification tool (MVP must-have)
- Queue of: AI-drafted research awaiting approval, change-detected sources, open conflicts, stale facts.
- Approve / edit / reject with mandatory source URL. Nothing AI-drafted enters the catalog without approval.

## Attestation rules engine (product rule #3)
- Data: `attestation_steps` (authority, title, why, required_documents, official_url,
  processing-time estimate, fee note, `source_id`) and `attestation_rules`
  (conditions → step, order, dependencies).
- Conditions are a typed, zod-validated predicate over the student profile: education level,
  board (e.g. Federal/Punjab boards vs. foreign O/A-levels), destination country, target
  university, application portal.
- Engine = pure function `resolveChecklist(profile, rules, steps) → OrderedStep[]`; each step
  carries why, docs, official link, processing estimate, deadline, status, and its source.
- **No authority-specific branching in code.** If a new process appears (e.g. HEC's online Degree
  Attestation System, effective 11 May 2026 per the PDF snapshot), it's new rows, not new `if`s.
- Processing times are estimates, never guarantees. Fees are shown only from a fresh source with
  "verify current fee" copy.
- PDF facts about HEC/IBCC fees and steps are a **snapshot — needs verification** before seeding.

## Tests that must exist
- Changing a rule row changes `resolveChecklist` output with zero code change.
- Stale source → `isStale: true` in API payload.
- Two conflicting sources → `hasConflict: true`; neither value silently chosen.
- Re-verification with changed hash does not mutate the fact.
