import {
  DIVISIONS,
  EXTRACTION_FIELDS,
  GRADING_SCHEMES,
  scoreBandFor,
  type AnalyzableDocumentType,
  type Confidence,
  type EnglishTest,
  type ExtractedField,
  type ExtractionFieldKey,
} from '@wayfare/shared';
import type { ModelOutput } from './document-analysis.schema.js';

/**
 * Deterministic checks on what the model proposed (product rule #4). A failed check never fixes a
 * value — it downgrades it to `low`, so the student is asked to confirm. Pure and side-effect free.
 */

export interface ValidatedExtraction {
  detectedType: ModelOutput['documentType'];
  typeMatches: boolean;
  fields: ExtractedField[];
  overallConfidence: Confidence;
  needsReview: boolean;
}

const NUMERIC_KEYS: readonly ExtractionFieldKey[] = [
  'grade_value',
  'grade_scale',
  'overall',
  'listening',
  'reading',
  'writing',
  'speaking',
];
const DATE_KEYS: readonly ExtractionFieldKey[] = [
  'completion_date',
  'test_date',
  'expiry_date',
];
const SUBSCORE_KEYS: readonly ExtractionFieldKey[] = [
  'listening',
  'reading',
  'writing',
  'speaking',
];

/** Fields that must be present for each type; a missing one is flagged for the student. */
const REQUIRED: Record<AnalyzableDocumentType, readonly ExtractionFieldKey[]> =
  {
    transcript: [
      'student_name',
      'institution',
      'qualification_title',
      'grading_scheme',
      'completion_date',
    ],
    degree_certificate: [
      'student_name',
      'institution',
      'qualification_title',
      'completion_date',
    ],
    provisional_certificate: [
      'student_name',
      'institution',
      'qualification_title',
      'completion_date',
    ],
    english_test_report: [
      'candidate_name',
      'test_name',
      'test_date',
      'overall',
    ],
    passport: ['full_name', 'nationality', 'expiry_date'],
  };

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

const RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };
const lowest = (values: Confidence[]): Confidence =>
  values.reduce<Confidence>((a, b) => (RANK[b] < RANK[a] ? b : a), 'high');

export function parseNumber(value: string): number | null {
  const cleaned = value.replace(/,/g, '').trim();
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** YYYY-MM-DD or YYYY-MM that is a real calendar date. */
export function parseDocDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : 1];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d
    ? date
    : null;
}

export function normalizeTestName(value: string): EnglishTest | null {
  return TEST_NAMES[value.trim().toLowerCase().replace(/\s+/g, ' ')] ?? null;
}

export function validateExtraction(
  declaredType: AnalyzableDocumentType,
  output: ModelOutput,
  now: Date,
): ValidatedExtraction {
  const expected = EXTRACTION_FIELDS[
    declaredType
  ] as readonly ExtractionFieldKey[];
  const required = REQUIRED[declaredType];
  const fields = new Map<ExtractionFieldKey, ExtractedField>();

  for (const key of expected) {
    const proposed = output.fields.find((f) => f.key === key);
    const raw = proposed?.value?.trim().slice(0, 200) ?? '';
    const value = raw === '' ? null : raw;
    fields.set(key, {
      key,
      value,
      confidence:
        value === null
          ? required.includes(key)
            ? 'low'
            : 'high'
          : (proposed?.confidence ?? 'low'),
      evidence:
        value === null
          ? required.includes(key)
            ? 'Not found on the document — please add it'
            : null
          : (proposed?.evidence?.slice(0, 120) ?? null),
      confirmedByStudent: false,
    });
  }

  const flag = (key: ExtractionFieldKey, reason: string) => {
    const field = fields.get(key);
    if (field && field.value !== null)
      fields.set(key, { ...field, confidence: 'low', evidence: reason });
  };
  const num = (key: ExtractionFieldKey) => {
    const v = fields.get(key)?.value;
    return v == null ? null : parseNumber(v);
  };

  // Format checks.
  for (const key of expected) {
    const value = fields.get(key)?.value;
    if (value == null) continue;
    if (NUMERIC_KEYS.includes(key) && parseNumber(value) === null)
      flag(key, 'Not a plain number — please check');
    if (DATE_KEYS.includes(key)) {
      const date = parseDocDate(value);
      if (!date) flag(key, 'Not a valid date — please check');
      else if (
        key !== 'expiry_date' &&
        date.getTime() > now.getTime() + 366 * 86_400_000
      ) {
        flag(key, 'Date is more than a year in the future — please check');
      }
    }
  }

  // Academic consistency: scheme known, value within its scale (ADR-008: never converted).
  const scheme = fields
    .get('grading_scheme')
    ?.value?.toLowerCase()
    .replace(/\s+/g, '_');
  if (
    scheme !== undefined &&
    !(GRADING_SCHEMES as readonly string[]).includes(scheme)
  ) {
    flag('grading_scheme', 'Unknown grading scheme — please check');
  }
  const division = fields.get('division')?.value?.toLowerCase();
  if (
    division !== undefined &&
    !(DIVISIONS as readonly string[]).some((d) => division.includes(d))
  ) {
    flag('division', 'Unknown division — please check');
  }
  const gradeValue = num('grade_value');
  const gradeScale = num('grade_scale');
  if (gradeValue !== null && gradeScale !== null && gradeValue > gradeScale) {
    flag('grade_value', 'Higher than its scale or total — please check');
    flag('grade_scale', 'Lower than the result — please check');
  }
  if (scheme === 'cgpa' && gradeScale !== null && gradeScale > 10)
    flag('grade_scale', 'CGPA scales are usually 4, 5 or 10 — please check');
  if (scheme === 'percentage' && gradeValue !== null && gradeValue > 100)
    flag('grade_value', 'A percentage can’t be above 100');
  if (
    declaredType === 'transcript' &&
    (scheme === 'cgpa' || scheme === 'percentage' || scheme === 'marks') &&
    fields.get('grade_value')?.value == null
  ) {
    fields.set('grade_value', {
      key: 'grade_value',
      value: null,
      confidence: 'low',
      evidence: 'Overall result not found — please add it',
      confirmedByStudent: false,
    });
  }

  // English test: score bands per test format (validation only, not admission requirements).
  const testValue = fields.get('test_name')?.value;
  if (testValue != null) {
    const test = normalizeTestName(testValue);
    if (!test) flag('test_name', 'Unknown test — please check');
    else {
      // TOEFL iBT: 1–6 from 21 Jan 2026, 0–120 before; the report's own test date decides, else
      // the number. Flags only, never accepts: the student confirms on the review screen.
      const testDate = fields.get('test_date')?.value;
      const parsedDate = testDate == null ? null : parseDocDate(testDate);
      const overall = num('overall');
      const rules = scoreBandFor(
        test,
        overall ?? undefined,
        parsedDate ? parsedDate.toISOString().slice(0, 10) : undefined,
      );
      const inBand = (
        v: number,
        r: { min: number; max: number; step: number },
      ) =>
        v >= r.min &&
        v <= r.max &&
        Math.abs(v / r.step - Math.round(v / r.step)) < 1e-9;
      if (overall !== null && !inBand(overall, rules))
        flag('overall', `Outside the ${testValue} score range — please check`);
      for (const key of SUBSCORE_KEYS) {
        const v = num(key);
        if (v !== null && (!rules.sub || !inBand(v, rules.sub)))
          flag(key, 'Outside the section score range — please check');
      }
    }
  }

  // An unreadable document is never trusted.
  if (!output.readable) {
    for (const [key, field] of fields) {
      fields.set(key, {
        ...field,
        confidence: 'low',
        evidence: field.evidence ?? 'Document was hard to read',
      });
    }
  }

  const list = [...fields.values()];
  const typeMatches = output.documentType === declaredType;
  const needsReview = !typeMatches || list.some((f) => f.confidence === 'low');
  return {
    detectedType: output.documentType,
    typeMatches,
    fields: list,
    overallConfidence: needsReview
      ? 'low'
      : lowest(list.filter((f) => f.value !== null).map((f) => f.confidence)),
    needsReview,
  };
}

/** After the student confirms or corrects fields. Type mismatch still needs a new upload. */
export function summarize(
  fields: ExtractedField[],
  typeMatches: boolean,
): Pick<ValidatedExtraction, 'needsReview' | 'overallConfidence'> {
  const needsReview =
    !typeMatches || fields.some((f) => f.confidence === 'low');
  return {
    needsReview,
    overallConfidence: needsReview
      ? 'low'
      : lowest(fields.filter((f) => f.value !== null).map((f) => f.confidence)),
  };
}
