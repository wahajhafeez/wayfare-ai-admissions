# Wayfare — Phase 2 backlog

Written 2026-11-26, after T1–T10 were built. Everything below is **not done yet**. Ordered by what blocks a real
launch first. Product rules still apply to every item (no guarantees or scores, every fact sourced, attestation as
data, narrow agents, MVP scope).

## A. Must do before real students use it

### A1. Verified data entry (blocks matching and roadmap being useful)
The app ships with **zero catalog facts** on purpose. Each fact goes in through `/admin` with a Source an admin has
opened and checked.

| # | What | Where in the app | Notes from first research pass (2026-11-26) — **verify again before entering** |
|---|---|---|---|
| 1 | TU Delft — MSc Computer Science | `/admin/universities` → programs, requirements, language, deadline | Source: tudelft.nl admission-requirements page. CGPA ≥ 75% of the scale maximum (country-specific rules may apply). IELTS 7.0 overall, 6.5 each section. TOEFL iBT new scale (after 21 Jan 2026): 5 overall / 4.5 per section; old scale 100 / 22. Cambridge C1/C2 185. English exemption only for AU/CA/IE/NZ/UK/US nationals or degrees. Tuition 2026 €25,633 was from a secondary site — **unverified, find the official fee page** |
| 2 | UvA — MSc Software Engineering | same | Non-EU deadline 31 January 23:59 CEST. Minimum GPA 3.0 (US) / 2.1 / C (ECTS) — Pakistani CGPA has no rule yet → stays "uncertain". €100 application fee. Studielink + SIS + DataNose. Test scores are on a separate page — read it. 2027-28 tuition not confirmed (secondary site showed €34,400 non-EU for 2025/26) |
| 3 | University of Twente — CS | same | 2027-28 institutional fee: lower €18,720, higher €22,320 (CS is higher-rate). Requirements and deadlines still to read |
| 4 | German programs (Uni-Assist) | same + portal `uni_assist` | None researched yet. Pick 5–10 English-taught CS/Data/EE master's programs. Uni-Assist fees and VPD process: official page only |
| 5 | Requirement rules | requirement form → "Automatic check" | Write `min_grade` only when the source states a scale Pakistani students use; otherwise leave empty (shows "uncertain" with the source text) |

### A2. Attestation steps and rules (blocks the checklist)
Nothing seeded. Research each on its **official** page, then `/admin/attestation`: add the step with source, then a
rule saying who it applies to.

- HEC degree attestation (bachelor's/master's) — process, documents, fee note, processing estimate.
- IBCC equivalence / attestation for Matric/FSc and O/A levels (rule: `awardingBodyIncludes` Cambridge, Edexcel…).
- MOFA attestation, and whether DE/NL embassies require it or accept apostille (Pakistan joined the Apostille
  Convention — verify current status and what each embassy accepts).
- Sworn translation (only if a document isn't in English/German/Dutch).
- APS certificate for Germany (if applicable to Pakistani applicants — verify on the German embassy page).
- PDF facts about HEC fees/deadlines are a snapshot: never copy them in without the live source.

### A3. Payment provider (D4)
- Choose a provider that supports Pakistani cards/wallets (local gateway vs merchant-of-record). Not researched yet.
- Implement `PaymentProvider` for it: hosted checkout URL + **signed webhook** `POST /billing/webhook/:provider`
  → same `markPaid` path; refunds; failed/cancelled states in the UI.
- Validate the price with real students (currently a placeholder `ASSESSMENT_PRICE_MINOR=500000`, Rs 5,000).

### A4. Deploy (D5, D9, D10)
- Hosting for web, API, worker; managed Postgres with pgvector.
- Object storage + region (D10); SSE-KMS; least-privilege IAM.
- Malware scanning of uploads before analysis (D9) — the production guard already refuses to run without it.
- Paid LLM tier (the free Gemini tier may use inputs for training; consent copy must match the real provider).
- Secrets in the host's secret store; CSRF and rate-limit review; audit-log permissions (revoke update/delete).

### A5. Accounts (D6)
- Email provider; email verification and password reset (`/auth/verify-email`, `/auth/password-reset`).

### A6. Testing on real flows
- Live browser test of T5–T10 end to end: admin enters one sourced program + one attestation step → student
  shortlists → buys (test mode) → builds roadmap → updates tasks.
- Playwright e2e for that path.

## B. Known gaps in what was built

- **TOEFL iBT new 1–6 scale (Jan 2026):** profile test-score rules still assume 0–120. Add the new scale to
  `TEST_SCORE_RULES` and let students say which scale their report uses. Matcher already says "uncertain" when scales differ.
- **Confirmed extraction → profile:** values a student confirms on a document are not copied into the profile yet.
- **Programs stuck in `needs_reverification`:** no automatic return to `active` after an admin re-checks; add a
  "re-verified, back to active" action.
- **Re-verification false alarms:** whole-page hashing; add per-section selectors per source if noisy.
- **Match history:** matching is computed on read (ADR-017); store snapshots only if analytics or "what changed" need it.
- **LLM-drafted requirement rules:** narrow agent that drafts a `rule` from requirement text for admin approval
  (never decides a verdict).
- **Roadmap reminders:** no email/push reminders for due or at-risk tasks (needs D6).
- **Dashboard:** doesn't yet summarize matches, roadmap progress or at-risk tasks.

## C. Should-have features from the PDF (after launch basics)

- Scholarship finder (sourced scholarships, eligibility as rules).
- Application tracker (`applications`, `application_documents`).
- Copilot Q&A grounded only in verified sources (pgvector retrieval, citations required).
- CV / motivation-letter assistant.
- Notifications.
- Counselor/organisation dashboard (could-have, post-MVP).

## D. Housekeeping

- Wahaj reviews the T5–T10 diff, then commits per ticket (`feat/T07-matching`, …) and pushes himself.
- Run `pnpm run db:migrate` on every environment (migrations 0005–0008).
- Keep `docs/IMPLEMENTATION_PROGRESS.md` updated as each item closes.
