import { z } from 'zod';
import { confidenceSchema } from './confidence.js';
import type { DocumentType } from './documents.js';
import { extractionFieldKeySchema, extractionSchema, type ExtractedField } from './extraction.js';
import {
  DIVISIONS,
  ENGLISH_TESTS,
  GRADING_SCHEMES,
  SUBSCORE_KEYS,
  type EducationRecord,
  type EducationRecordInput,
  type EnglishTest,
  type TestScore,
  type TestScoreInput,
} from './profile.js';

/**
 * Copying what a document says into the profile (REMAINING_WORK P2, 2026-12-26).
 *
 * The reading never changes the profile by itself. Wayfare lists, value by value, what the document
 * says next to what the profile says; the student ticks the values to take over and that choice is
 * their confirmation (product rule #4 — nothing extracted is a fact until the student confirms it).
 * Only values that parse into the profile's own shape are offered; anything else is listed as skipped
 * with the reason. Values are copied as printed — no grade conversion (ADR-008).
 */

export const PROFILE_APPLY_TARGETS = ['education_record', 'test_score'] as const;
export type ProfileApplyTarget = (typeof PROFILE_APPLY_TARGETS)[number];

const scalar = z.union([z.string(), z.number()]);

export const profileChangeSchema = z.object({
  /** The extraction field this value comes from. */
  sourceKey: extractionFieldKeySchema,
  /**
   * Changes that only make sense together carry one group id, and the student ticks the group:
   * the grade (scheme, value, scale, division) and a date's year and month. The API refuses a
   * group chosen in part. Single values use their own source key as the group.
   */
  group: z.string(),
  /** The profile field it would set (e.g. `gradeValue`). */
  field: z.string(),
  label: z.string(),
  current: scalar.nullable(),
  proposed: scalar,
  confidence: confidenceSchema,
  confirmedByStudent: z.boolean(),
});
export type ProfileChange = z.infer<typeof profileChangeSchema>;

export const profileSuggestionsSchema = z.object({
  target: z.enum(PROFILE_APPLY_TARGETS).nullable(),
  linkedId: z.uuid().nullable(),
  /** Values that differ from the profile and can be taken over. */
  changes: z.array(profileChangeSchema),
  /** Values read from the document that cannot be used, with the reason. */
  skipped: z.array(z.object({ sourceKey: extractionFieldKeySchema, reason: z.string() })),
});
export type ProfileSuggestions = z.infer<typeof profileSuggestionsSchema>;

export const applyExtractionRequestSchema = z.object({
  sourceKeys: z.array(extractionFieldKeySchema).min(1).max(20),
});
export type ApplyExtractionRequest = z.infer<typeof applyExtractionRequestSchema>;

export const applyExtractionResponseSchema = z.object({
  applied: z.array(extractionFieldKeySchema),
  suggestions: profileSuggestionsSchema,
  extraction: extractionSchema,
});
export type ApplyExtractionResponse = z.infer<typeof applyExtractionResponseSchema>;

// ─── Parsing what the document says ────────────────────────────────────────────

/**
 * A plain printed number, optionally followed by "%", "/ <scale>" or "marks" ("3.21", "3.21 / 4.00",
 * "87%"). Anything else — "A+", "1e9", "Grade 12: 85%" — is not copied: a loose match would
 * silently pick the wrong number.
 */
export function parseLeadingNumber(text: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?:%|\/\s*\d+(?:\.\d+)?|marks)?\s*$/i.exec(text);
  if (!m?.[1]) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/** "YYYY-MM-DD" or "YYYY-MM" → year and month; a bare "YYYY" → year only. */
export function parseYearMonth(text: string): { year: number; month: number | null } | null {
  const m = /^\s*(\d{4})(?:-(\d{2}))?(?:-\d{2})?\s*$/.exec(text);
  if (!m) return null;
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : null;
  if (month !== null && (month < 1 || month > 12)) return null;
  return { year, month };
}

const DIVISION_WORDS: Record<string, (typeof DIVISIONS)[number]> = {
  first: 'first', '1st': 'first', second: 'second', '2nd': 'second', third: 'third', '3rd': 'third',
};
export function parseDivision(text: string): (typeof DIVISIONS)[number] | null {
  const word = text.trim().toLowerCase().split(/\s+/)[0] ?? '';
  return Object.hasOwn(DIVISION_WORDS, word) ? DIVISION_WORDS[word]! : null;
}

const TEST_NAMES: Record<string, EnglishTest> = {
  'ielts academic': 'ielts_academic',
  ielts: 'ielts_academic',
  'toefl ibt': 'toefl_ibt',
  toefl: 'toefl_ibt',
  'pte academic': 'pte_academic',
  pte: 'pte_academic',
  'duolingo english test': 'duolingo',
  duolingo: 'duolingo',
};
export function parseTestName(text: string): EnglishTest | null {
  const key = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (Object.hasOwn(TEST_NAMES, key)) return TEST_NAMES[key]!;
  return (ENGLISH_TESTS as readonly string[]).includes(key) ? (key as EnglishTest) : null;
}

const isIsoDate = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text.trim()) && !Number.isNaN(Date.parse(text.trim()));

// ─── Proposals ────────────────────────────────────────────────────────────────

type Linked =
  | { target: 'education_record'; record: EducationRecord }
  | { target: 'test_score'; score: TestScore }
  | null;

export const PROFILE_FIELD_LABELS: Record<string, string> = {
  institution: 'Institution',
  awardingBody: 'Board / awarding body',
  gradingScheme: 'Grading scheme',
  gradeValue: 'Grade',
  gradeScale: 'Grade scale',
  division: 'Division',
  completionYear: 'Completion year',
  completionMonth: 'Completion month',
  test: 'Test',
  status: 'Status',
  testDate: 'Test date',
  overall: 'Overall',
  listening: 'Listening',
  reading: 'Reading',
  writing: 'Writing',
  speaking: 'Speaking',
};

/**
 * What the document would change on the linked profile record. Pure: the API supplies the linked
 * record, the UI renders the list. Fields with no value, unparseable values, and values equal to the
 * profile's are left out (the latter silently — nothing to do).
 */
export function proposeProfileChanges(
  fields: readonly ExtractedField[],
  documentType: DocumentType,
  linked: Linked,
): ProfileSuggestions {
  const changes: ProfileChange[] = [];
  const skipped: ProfileSuggestions['skipped'] = [];
  if (!linked) return { target: null, linkedId: null, changes, skipped };

  const offer = (
    f: ExtractedField,
    field: string,
    current: string | number | null,
    proposed: string | number,
    group = f.key as string,
  ) => {
    if (current !== null && String(current) === String(proposed)) return;
    changes.push({
      sourceKey: f.key,
      group,
      field,
      label: PROFILE_FIELD_LABELS[field] ?? field,
      current,
      proposed,
      confidence: f.confidence,
      confirmedByStudent: f.confirmedByStudent,
    });
  };
  const skip = (f: ExtractedField, reason: string) => skipped.push({ sourceKey: f.key, reason });
  const value = (f: ExtractedField | undefined) => (f?.value && f.value.trim() !== '' ? f.value.trim() : null);
  const byKey = new Map(fields.map((f) => [f.key, f]));

  if (linked.target === 'education_record') {
    const r = linked.record;
    for (const f of fields) {
      const v = value(f);
      if (v === null) continue;
      if (f.key === 'institution') offer(f, 'institution', r.institution, v);
      else if (f.key === 'awarding_body') offer(f, 'awardingBody', r.awardingBody, v);
      else if (f.key === 'completion_date') {
        const ym = parseYearMonth(v);
        if (!ym) skip(f, `"${v}" is not a date (YYYY-MM-DD or YYYY-MM)`);
        else if (ym.month === null && r.completionMonth !== null) {
          skip(f, 'the document gives only a year and your profile has a month — change it by hand');
        } else {
          offer(f, 'completionYear', r.completionYear, ym.year);
          if (ym.month !== null) offer(f, 'completionMonth', r.completionMonth, ym.month);
        }
      }
    }

    // The grade is one thing: scheme, value, scale and division only mean something together, so
    // they are offered — and ticked — as one group, shaped by the scheme the document states.
    const schemeField = byKey.get('grading_scheme');
    const schemeText = value(schemeField);
    const scheme = schemeText ? schemeText.toLowerCase().replace(/[\s-]+/g, '_') : null;
    const gradeFields = ['grade_value', 'grade_scale', 'division'] as const;
    if (schemeField && schemeText && !(GRADING_SCHEMES as readonly string[]).includes(scheme ?? '')) {
      skip(schemeField, `"${schemeText}" is not one of the grading schemes the profile knows`);
    }
    const knownScheme = scheme && (GRADING_SCHEMES as readonly string[]).includes(scheme) ? scheme : null;
    if (!knownScheme) {
      for (const key of gradeFields) {
        const f = byKey.get(key);
        if (f && value(f) !== null) skip(f, 'the document’s grading scheme wasn’t read, so this can’t be copied on its own');
      }
    } else {
      const GRADE = 'grade';
      const wants = {
        value: knownScheme === 'cgpa' || knownScheme === 'percentage' || knownScheme === 'marks',
        scale: knownScheme === 'cgpa' || knownScheme === 'marks',
        division: knownScheme === 'division',
      };
      offer(schemeField!, 'gradingScheme', r.gradingScheme, knownScheme, GRADE);
      for (const key of gradeFields) {
        const f = byKey.get(key);
        const v = value(f);
        if (!f || v === null) continue;
        if (key === 'grade_value') {
          const n = parseLeadingNumber(v);
          if (!wants.value) skip(f, `a ${knownScheme.replace('_', ' ')} result has no single number on the profile`);
          else if (n === null) skip(f, `"${v}" is not a plain number`);
          else offer(f, 'gradeValue', r.gradeValue, n, GRADE);
        } else if (key === 'grade_scale') {
          const n = parseLeadingNumber(v);
          if (!wants.scale) skip(f, `a ${knownScheme.replace('_', ' ')} result has no separate scale on the profile`);
          else if (n === null) skip(f, `"${v}" is not a plain number`);
          else offer(f, 'gradeScale', r.gradeScale, n, GRADE);
        } else {
          const d = parseDivision(v);
          if (!wants.division) skip(f, 'the profile keeps a division only for division-graded results');
          else if (!d) skip(f, `"${v}" is not first, second or third`);
          else offer(f, 'division', r.division, d, GRADE);
        }
      }
    }
  } else {
    const s = linked.score;
    for (const f of fields) {
      const v = value(f);
      if (v === null) continue;
      switch (f.key) {
        case 'test_name': {
          const test = parseTestName(v);
          if (!test) skip(f, `"${v}" is not a test the profile knows`);
          else offer(f, 'test', s.test, test);
          break;
        }
        case 'test_date':
          if (isIsoDate(v)) offer(f, 'testDate', s.testDate, v);
          else skip(f, `"${v}" is not a date (YYYY-MM-DD)`);
          break;
        case 'overall': {
          const n = parseLeadingNumber(v);
          if (n === null) skip(f, `"${v}" is not a plain number`);
          else {
            offer(f, 'overall', s.overall, n);
            // A result on a booked or planned test makes it "taken" — shown, not implied.
            if (s.status !== 'taken') offer(f, 'status', s.status, 'taken', 'overall');
          }
          break;
        }
        case 'listening':
        case 'reading':
        case 'writing':
        case 'speaking': {
          const n = parseLeadingNumber(v);
          if (n === null) skip(f, `"${v}" is not a plain number`);
          else offer(f, f.key, s.subscores?.[f.key] ?? null, n);
          break;
        }
        default:
          break;
      }
    }
  }

  void documentType; // the link decides the target; the type only chose which fields were read
  return {
    target: linked.target,
    linkedId: linked.target === 'education_record' ? linked.record.id : linked.score.id,
    changes,
    skipped,
  };
}

// ─── Merging chosen changes into a full input for the profile schemas ─────────

/** The record with the chosen changes, as `educationRecordInputSchema` input (validated by the caller). */
export function mergeEducationChanges(record: EducationRecord, chosen: readonly ProfileChange[]): EducationRecordInput {
  const input: EducationRecordInput = {
    level: record.level,
    status: record.status,
    institution: record.institution,
    awardingBody: record.awardingBody,
    ...(record.fieldOfStudy ? { fieldOfStudy: record.fieldOfStudy } : {}),
    ...(record.durationYears !== null ? { durationYears: record.durationYears } : {}),
    gradingScheme: record.gradingScheme,
    ...(record.gradeValue !== null ? { gradeValue: record.gradeValue } : {}),
    ...(record.gradeScale !== null ? { gradeScale: record.gradeScale } : {}),
    ...(record.division ? { division: record.division } : {}),
    subjects: record.subjects,
    completionYear: record.completionYear,
    ...(record.completionMonth !== null ? { completionMonth: record.completionMonth } : {}),
  };
  const out = input as Record<string, unknown>;
  for (const c of chosen) out[c.field] = c.proposed;
  // A percentage has no separate scale; the schema fixes it at 100 and rejects anything else.
  if (out.gradingScheme === 'percentage') delete out.gradeScale;
  return input;
}

/** The test with the chosen changes, as `testScoreInputSchema` input. A score makes a booked test "taken". */
export function mergeTestScoreChanges(score: TestScore, chosen: readonly ProfileChange[]): TestScoreInput {
  const subs: Partial<Record<(typeof SUBSCORE_KEYS)[number], number>> = { ...(score.subscores ?? {}) };
  const input: TestScoreInput = {
    test: score.test,
    status: score.status,
    ...(score.overall !== null ? { overall: score.overall } : {}),
    ...(score.testDate ? { testDate: score.testDate } : {}),
  };
  for (const c of chosen) {
    if ((SUBSCORE_KEYS as readonly string[]).includes(c.field)) {
      subs[c.field as (typeof SUBSCORE_KEYS)[number]] = Number(c.proposed);
    } else if (c.field === 'test') input.test = c.proposed as EnglishTest;
    else if (c.field === 'testDate') input.testDate = String(c.proposed);
    else if (c.field === 'overall') input.overall = Number(c.proposed);
    else if (c.field === 'status') input.status = 'taken';
  }
  if (Object.keys(subs).length) input.subscores = subs;
  if (input.overall !== undefined || input.subscores) input.status = 'taken';
  return input;
}

/** Source keys grouped as the student ticks them (see `ProfileChange.group`). */
export function groupChanges(changes: readonly ProfileChange[]): { group: string; changes: ProfileChange[] }[] {
  const out = new Map<string, ProfileChange[]>();
  for (const c of changes) {
    const list = out.get(c.group);
    if (list) list.push(c);
    else out.set(c.group, [c]);
  }
  return [...out].map(([group, list]) => ({ group, changes: list }));
}

/**
 * The chosen changes must cover each touched group whole (a scheme without its value, or a year
 * without its month, is half a fact). Returns the source keys that are missing, empty when fine.
 */
export function missingFromGroups(changes: readonly ProfileChange[], chosenKeys: ReadonlySet<string>): string[] {
  const missing = new Set<string>();
  for (const { changes: list } of groupChanges(changes)) {
    const keys = new Set(list.map((c) => c.sourceKey));
    const picked = [...keys].filter((k) => chosenKeys.has(k));
    if (picked.length > 0 && picked.length < keys.size) {
      for (const k of keys) if (!chosenKeys.has(k)) missing.add(k);
    }
  }
  return [...missing];
}

/** True when the saved record carries the change as proposed (the schema may normalise a value away). */
export function changeWasWritten(change: ProfileChange, saved: Record<string, unknown>): boolean {
  if ((SUBSCORE_KEYS as readonly string[]).includes(change.field)) {
    const subs = saved.subscores as Record<string, unknown> | null | undefined;
    return subs?.[change.field] === change.proposed;
  }
  return saved[change.field] === change.proposed;
}
