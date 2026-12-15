# Wayfare — Project Overview

> Condensed from **Wayfare Product Strategy v1 (PDF)**, the source of truth. When this file and the
> PDF differ, the PDF wins. Facts about HEC/IBCC/Uni-Assist processes and fees are a 2026 snapshot
> and **must be re-verified** against official portals before being shown to users.

## Vision & positioning

A single, trustworthy workspace that turns a Pakistani student's real academic profile into a
**verified list of matching European programs**, a **document-readiness checklist** and a
**week-by-week roadmap** — replacing the fragmented, consultant-dependent process.

- **Positioning:** the admissions operating system that converts real documents and profile into a
  verified, explainable plan — so students need a consultant less, and consultants can serve more students well.
- **Hero:** "Know exactly where you stand — and exactly what's next."
- **Tagline:** "Your admissions journey, mapped."
- **Core promise:** never a guarantee of admission, scholarship or visa; always a sourced, current
  picture of where you stand and what's next.

### The problem
Students reconcile at least six unsynchronized systems: their own transcripts/certificates,
HEC/IBCC attestation rules, each university's admission page, portals (Uni-Assist, Studielink,
Campus France), scholarship databases, and visa/embassy requirements. None know the student's profile.
Students hire consultants for **assembly and sequencing**, especially the Pakistan attestation chain.

### Defensible advantage
Verified, source-tracked requirements knowledge base; Pakistan-specific attestation rules engine
validated against real cases; outcome data that calibrates matching; consultant distribution.

## Users

**B2C personas:** Aisha (bachelor's, A-levels, IELTS 6.0) · Bilal (master's, BSc CS 3.2/4.0,
comparing DE/NL/PL) · Dr. Sana (PhD, supervisors/funded positions) · Umar (working professional,
pays for time saved) · Fatima (incomplete documentation, needs exact attestation sequence) ·
ex-consultant clients wanting transparency.

**B2B:** consultants/agencies — repeated research, spreadsheet/WhatsApp tracking, slow counselor onboarding.

## Student journey (PDF §5)
Landing → sign up → nationality + destination interest → education profile → upload documents →
AI document analysis + confidence → missing-info checklist & completeness % → program matching
(highly / potentially / not-yet compatible, each explained) → scholarship matching → personalized
roadmap → task board + deadlines → document prep (HEC/IBCC steps, CV, motivation letter) →
application tracker (portal guidance) → student logs submission → result & deadline tracking →
visa preparation checklist.

## Scope

### MVP — Must have (PDF §14)
Auth · student profile · document upload + basic extraction · profile completeness scoring ·
manually verified university/program database (Germany, Netherlands **+ 2–3 more**, see open
question below) · search & filters · explainable matching · deadline display · personalized roadmap ·
basic task list · source links on every claim · minimal admin verification tool · payment for the
one-time assessment.

### Should have
Scholarship discovery · application tracker (manual status) · email reminders · grounded AI copilot · CV analysis.

### Could have
Motivation letter assistant · single-org consultant dashboard · push notifications · broader attestation rules coverage.

### Later
Full multi-country attestation engine · native mobile apps · multi-org consultant SaaS with billing ·
WhatsApp/Telegram reminders · analytics dashboards · expansion beyond Pakistan→Europe.

### ❌ Explicitly do NOT build in MVP (PDF §18)
Automated application submission on the student's behalf · fully automated visa processing ·
probability-style "90% chance of admission" score · native mobile apps before the web product is
validated · a full CRM · social/community features · a university ranking engine · automated
document attestation · payment/financial handling beyond subscription billing.

> **Open question:** the PDF's MVP table says "Germany, Netherlands + 2–3 more"; the project
> instructions and ticket 7 say "Germany + Netherlands only". Current working assumption:
> **Germany + Netherlands only** for the MVP dataset, others later. Confirm before ticket 5 seeding.

## Build order (PDF §20)
- **Build first:** auth + profile → document upload + extraction → manually verified DE + NL dataset → explainable matching → roadmap generator.
- **Build second:** scholarship matching, application tracker, grounded copilot, CV assistant, reminders.
- **Postpone:** consultant multi-org SaaS, native mobile, motivation-letter generation, more source countries, WhatsApp automation.

## Monetization (PDF §15 — no price is final)
Free tier (basic profile, limited search, a few AI questions) · **one-time profile assessment**
(primary entry point) · premium subscription for the application season · consultant tiers priced after interviews.

## Expansion (PDF §16)
Phase 0 research/architecture/data → Phase 1 Pakistan→Europe MVP → Phase 2 intelligence layer →
Phase 3 consultant SaaS → Phase 4 India/Bangladesh/Nepal/Sri Lanka → Phase 5 global. Exit criteria are evidence-based.

## Key risks & mitigations (PDF §18)
| Risk | Mitigation |
|---|---|
| AI hallucinates a requirement/deadline/scholarship | Every claim traces to a Source; retrieval-grounded agents; low confidence shown as uncertain |
| Government process changes under hardcoded workflow (HEC May 2026 change) | Rules engine driven by data; scheduled re-verification of regulatory pages |
| Students over-trust the platform | Persistent "assist, not guarantee" framing |
| Scraping/copyright | Respect robots.txt/ToS; store structured facts not copied content; prefer official APIs + manual verification |
| Consultants see a threat | "Handle more students, not fewer"; B2B-only features |

## Research tasks that gate data (PDF §20 — none verified yet)
1. Current HEC attestation fee + turnaround on the e-Services portal · 2. IBCC equivalence rules by
board · 3. Uni-Assist member vs non-member German universities · 4. Campus France mandatory
nationalities/process · 5. Top 20 English-taught master's by Pakistani applicant volume · 6. Current
IELTS/TOEFL/PTE acceptance per shortlisted program · 7. Top 15 scholarships open to Pakistani nationals ·
8. MOFA/embassy legalization per destination · 9. Interview 15 students who used consultants ·
10. Interview 5 consultants.

## First 10 user tests (PDF §20)
Profile setup unaided · document upload flags a genuinely missing document · student understands why
a university was/wasn't matched · roadmap feels achievable · student trusts the "conflicting
information" flag more than a guess · would pay for the one-time assessment · consultant onboards a
counselor with in-product guidance · Pakistan attestation checklist matches HEC/IBCC today ·
reminders helpful not spammy · copilot never answers without a visible source.
