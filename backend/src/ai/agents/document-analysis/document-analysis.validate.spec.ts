import {
  normalizeTestName,
  parseDocDate,
  parseNumber,
  summarize,
  validateExtraction,
} from './document-analysis.validate.js';
import { cleanTranscript } from './fixtures/model-outputs.js';
import type { ExtractedField } from '@wayfare/shared';
import type { ModelOutput } from './document-analysis.schema.js';

const NOW = new Date('2026-11-23T00:00:00Z');
const transcript = (
  overrides: Partial<Record<string, string | null>>,
  extra: Partial<ModelOutput> = {},
): ModelOutput => ({
  ...(cleanTranscript as ModelOutput),
  ...extra,
  fields: cleanTranscript.fields.map((f) =>
    f.key in overrides ? { ...f, value: overrides[f.key] ?? null } : f,
  ) as ModelOutput['fields'],
});
const get = (fields: ExtractedField[], key: string) =>
  fields.find((f) => f.key === key);

describe('validateExtraction', () => {
  it('keeps values exactly as printed (no conversion)', () => {
    const r = validateExtraction('transcript', transcript({}), NOW);
    expect(get(r.fields, 'grade_value')).toMatchObject({
      value: '3.21',
      confirmedByStudent: false,
    });
  });

  it('marks a missing required field low and asks the student to add it', () => {
    const r = validateExtraction(
      'transcript',
      transcript({ student_name: null }),
      NOW,
    );
    expect(get(r.fields, 'student_name')).toMatchObject({
      value: null,
      confidence: 'low',
    });
    expect(r.needsReview).toBe(true);
  });

  it('treats an absent optional field as fine', () => {
    const r = validateExtraction(
      'transcript',
      transcript({ division: null }),
      NOW,
    );
    expect(get(r.fields, 'division')).toMatchObject({
      value: null,
      confidence: 'high',
    });
  });

  it.each([
    ['grade_value', '3.2.1', 'Not a plain number'],
    ['completion_date', '30/06/2022', 'Not a valid date'],
    ['completion_date', '2028-06-30', 'more than a year in the future'],
    ['grading_scheme', 'GPA-ish', 'Unknown grading scheme'],
  ])('flags %s = %s', (key, value, reason) => {
    const r = validateExtraction(
      'transcript',
      transcript({ [key]: value }),
      NOW,
    );
    expect(get(r.fields, key)).toMatchObject({ confidence: 'low' });
    expect(get(r.fields, key)?.evidence).toContain(reason);
  });

  it('flags a result above its scale', () => {
    const r = validateExtraction(
      'transcript',
      transcript({ grade_value: '4.2' }),
      NOW,
    );
    expect(get(r.fields, 'grade_value')?.confidence).toBe('low');
    expect(get(r.fields, 'grade_scale')?.confidence).toBe('low');
  });

  it('flags a percentage above 100', () => {
    const r = validateExtraction(
      'transcript',
      transcript({
        grading_scheme: 'percentage',
        grade_value: '104',
        grade_scale: null,
      }),
      NOW,
    );
    expect(get(r.fields, 'grade_value')?.confidence).toBe('low');
  });

  it('distrusts everything on an unreadable document', () => {
    const r = validateExtraction(
      'transcript',
      transcript({}, { readable: false }),
      NOW,
    );
    expect(r.fields.every((f) => f.confidence === 'low')).toBe(true);
  });

  it('only returns the fields of the declared type', () => {
    const r = validateExtraction(
      'passport',
      { documentType: 'passport', readable: true, fields: [] },
      NOW,
    );
    expect(r.fields.map((f) => f.key)).toEqual([
      'full_name',
      'nationality',
      'expiry_date',
    ]);
  });

  it('summarize clears review once low fields are confirmed, but never for a type mismatch', () => {
    const fields = [
      {
        key: 'student_name' as const,
        value: 'X',
        confidence: 'high' as const,
        evidence: null,
        confirmedByStudent: true,
      },
    ];
    expect(summarize(fields, true)).toEqual({
      needsReview: false,
      overallConfidence: 'high',
    });
    expect(summarize(fields, false).needsReview).toBe(true);
  });
});

describe('parsers', () => {
  it('parseNumber', () => {
    expect(parseNumber('1,050')).toBe(1050);
    expect(parseNumber('3.21')).toBe(3.21);
    expect(parseNumber('A+')).toBeNull();
  });
  it('parseDocDate', () => {
    expect(parseDocDate('2022-06')).toEqual(new Date(Date.UTC(2022, 5, 1)));
    expect(parseDocDate('2022-02-30')).toBeNull();
  });
  it('normalizeTestName', () => {
    expect(normalizeTestName('IELTS  Academic')).toBe('ielts_academic');
    expect(normalizeTestName('Cambridge C1')).toBeNull();
  });
});
