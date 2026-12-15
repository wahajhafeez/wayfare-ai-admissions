---
name: verified-data-entry
description: How to research and enter real catalog facts (universities, programs, requirements, matching rules, English requirements, deadlines) and Pakistan attestation steps/rules into Wayfare through the admin UI, each tied to an official source. Use when populating or correcting data, writing requirement rules, or adding HEC/IBCC/MOFA/embassy steps.
---

# Verified data entry — Wayfare

One confidently wrong deadline kills the product. Data enters **only** through `/admin`, from a page
you opened and read today. Never from memory, the PDF snapshot, blogs or this repo's notes.

## Order of work (admin UI)
1. **Source** (`/admin/sources`): the exact official URL, title, publisher, type (official university
   page > government/ministry > official portal > scholarship provider > embassy > institutional >
   secondary only if nothing official), confidence, re-verify window (short for deadlines/fees/language).
2. **University** (`/admin/universities`) — country DE or NL, city, official site.
3. **Portal** (`/admin/portals`) if new — Uni-Assist, Studielink or the university's own (`direct`).
4. **Program** (`/admin/programs/new`) — name, degree level, language, intake, tuition as stated
   (integer minor units, currency, period). There is no draft status: an `active` program reaches
   students' matches immediately, so enter its requirements and deadlines in the same sitting.
5. Per program, each citing its source:
   - **Requirements** — description copied faithfully (no conversion, no paraphrased thresholds), mandatory flag,
     optional **automatic check** (see rules below).
   - **English requirement** — test, overall and sub-scores exactly as published; waiver text if any.
   - **Deadlines** — kind, intake, date + time zone note as published.
6. **Attestation** (`/admin/attestation`): add the **step** (authority, title, why, documents one per
   line, official URL, processing days min/max as *estimates*, fee note only as the source states it),
   then a **rule**: conditions (education levels, awarding body contains, target degree, destination,
   portal type), order, "must come after", active from/to.

## Writing requirement rules (matcher input)
| Source says | Rule | Otherwise |
|---|---|---|
| "Bachelor's degree" | `degree_level: bachelor` | — |
| "Bachelor's in CS or a closely related field" | `subject` with the listed fields | vague wording → no rule (stays "uncertain" with the text shown) |
| "CGPA ≥ 2.5/4.0" (scale Pakistani students use) | `min_grade` cgpa, 2.5, scale 4 | German/Dutch grade, "75% of max", US GPA, ECTS letter → **no rule**; never convert |
| "Minimum 70%" | `min_grade` percentage 70 | — |
| "4-year bachelor / 240 ECTS" | `min_duration` 4 years only if years are stated | ECTS-only → no rule |

"Uncertain" with the source text is a correct, honest result. A wrong rule produces a confident lie.

## Attestation rules
- Rules are data: never add `if (board === …)` anywhere. A new or changed process = new step/rule rows.
- Process changed? Set `active to` on the old rule and add a new one — don't edit it in place (history).
- Apostille vs MOFA, APS for Germany, IBCC for O/A levels: confirm each on the official page for the
  current year before entering; embassy requirements differ by destination.

## Conflicts and changes
- Two official pages disagree → enter what one says, then **flag a conflict** (both values, both sources)
  from the fact's "flag a conflict" form. Never pick silently. Resolve only with a note after checking.
- Worker marks a source `change_detected` → re-read the page, update facts that changed, then mark the
  source verified and set affected programs back to `active`.

## Research notes already gathered
`docs/PHASE_2_BACKLOG.md` §A1 has first-pass notes for TU Delft, UvA and Twente with URLs — treat them
as leads to re-verify, not as facts.
