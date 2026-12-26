import { describe, expect, it } from 'vitest';
import type { ExtractedField } from './extraction.js';
import {
  mergeEducationChanges,
  mergeTestScoreChanges,
  parseDivision,
  parseLeadingNumber,
  parseTestName,
  parseYearMonth,
  proposeProfileChanges,
} from './extraction-apply.js';
import { educationRecordInputSchema, testScoreInputSchema, type EducationRecord, type TestScore } from './profile.js';

const field = (key: string, value: string | null, confidence: 'high' | 'medium' | 'low' = 'high'): ExtractedField =>
  ({ key, value, confidence, evidence: null, confirmedByStudent: false }) as ExtractedField;

const record: EducationRecord = {
  id: '019b0000-0000-7000-8000-000000000001',
  level: 'bachelor',
  status: 'completed',
  institution: 'X',
  awardingBody: 'X',
  fieldOfStudy: null,
  durationYears: 4,
  gradingScheme: 'percentage',
  gradeValue: 70,
  gradeScale: 100,
  division: null,
  subjects: [],
  completionYear: 2021,
  completionMonth: null,
};

describe('parsers', () => {
  it('read numbers, dates, divisions and test names as printed', () => {
    expect(parseLeadingNumber('3.21 / 4.00')).toBe(3.21);
    expect(parseLeadingNumber('1,050 marks')).toBe(1050);
    expect(parseLeadingNumber('n/a')).toBeNull();
    expect(parseYearMonth('2022-06-30')).toEqual({ year: 2022, month: 6 });
    expect(parseYearMonth('2022-06')).toEqual({ year: 2022, month: 6 });
    expect(parseYearMonth('June 2022')).toBeNull();
    expect(parseDivision('First Division')).toBe('first');
    expect(parseDivision('2nd')).toBe('second');
    expect(parseTestName('IELTS Academic')).toBe('ielts_academic');
    expect(parseTestName('Cambridge C1')).toBeNull();
  });
});

describe('proposeProfileChanges', () => {
  it('offers only values that differ, parses them, and names what it cannot use', () => {
    const out = proposeProfileChanges(
      [
        field('student_name', 'SAMPLE Bilal Raza'),
        field('institution', 'X'), // same → nothing to do
        field('awarding_body', 'SAMPLE University of Lahore'),
        field('grading_scheme', 'CGPA'),
        field('grade_value', '3.21'),
        field('grade_scale', '4.00'),
        field('division', null),
        field('completion_date', '2022-06-30', 'medium'),
        field('qualification_title', 'BS CS'),
      ],
      'transcript',
      { target: 'education_record', record },
    );
    expect(out.target).toBe('education_record');
    expect(out.linkedId).toBe(record.id);
    expect(out.changes.map((c) => [c.field, c.current, c.proposed])).toEqual([
      ['awardingBody', 'X', 'SAMPLE University of Lahore'],
      ['gradingScheme', 'percentage', 'cgpa'],
      ['gradeValue', 70, 3.21],
      ['gradeScale', 100, 4],
      ['completionYear', 2021, 2022],
      ['completionMonth', null, 6],
    ]);
    expect(out.changes.find((c) => c.field === 'completionYear')?.confidence).toBe('medium');
    expect(out.skipped).toEqual([]);
  });

  it('skips values that do not fit the profile and does nothing without a link', () => {
    const out = proposeProfileChanges(
      [field('grade_value', 'A+'), field('completion_date', 'Summer 2022'), field('grading_scheme', 'stars')],
      'transcript',
      { target: 'education_record', record },
    );
    expect(out.changes).toEqual([]);
    expect(out.skipped.map((s) => s.sourceKey)).toEqual(['grade_value', 'completion_date', 'grading_scheme']);
    expect(proposeProfileChanges([field('grade_value', '3.0')], 'transcript', null)).toMatchObject({
      target: null,
      changes: [],
    });
  });

  it('merged education changes pass the profile schema as a set', () => {
    const out = proposeProfileChanges(
      [field('grading_scheme', 'cgpa'), field('grade_value', '3.21'), field('grade_scale', '4.00')],
      'transcript',
      { target: 'education_record', record },
    );
    const parsed = educationRecordInputSchema.safeParse(mergeEducationChanges(record, out.changes));
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ gradingScheme: 'cgpa', gradeValue: 3.21, gradeScale: 4 });
    // Half a set is caught by the same schema (a CGPA needs its scale).
    const half = educationRecordInputSchema.safeParse(
      mergeEducationChanges(record, out.changes.filter((c) => c.field === 'gradingScheme')),
    );
    expect(half.success).toBe(false);
  });

  it('a score on a booked test makes it taken, with its sections', () => {
    const score: TestScore = {
      id: '019b0000-0000-7000-8000-000000000002',
      test: 'ielts_academic',
      status: 'booked',
      overall: null,
      subscores: null,
      testDate: '2026-11-02',
    };
    const out = proposeProfileChanges(
      [field('test_name', 'IELTS Academic'), field('overall', '7.0'), field('writing', '6.5'), field('test_date', '2026-11-02')],
      'english_test_report',
      { target: 'test_score', score },
    );
    expect(out.changes.map((c) => c.field)).toEqual(['overall', 'writing']);
    const parsed = testScoreInputSchema.safeParse(mergeTestScoreChanges(score, out.changes));
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ status: 'taken', overall: 7, subscores: { writing: 6.5 } });
  });
});
