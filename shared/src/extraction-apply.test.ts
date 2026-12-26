import { describe, expect, it } from 'vitest';
import type { ExtractedField } from './extraction.js';
import {
  changeWasWritten,
  groupChanges,
  mergeEducationChanges,
  mergeTestScoreChanges,
  missingFromGroups,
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
    expect(parseLeadingNumber('87%')).toBe(87);
    expect(parseLeadingNumber('1050 marks')).toBe(1050);
    // Anything that is not a plain printed number is left alone rather than guessed.
    for (const bad of ['n/a', 'A+', '1e9', '3,21', 'Grade 12: 85%', '-3']) expect(parseLeadingNumber(bad)).toBeNull();
    expect(parseDivision('constructor')).toBeNull();
    expect(parseTestName('constructor')).toBeNull();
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
    expect(out.changes.map((c) => [c.group, c.field, c.current, c.proposed])).toEqual([
      ['awarding_body', 'awardingBody', 'X', 'SAMPLE University of Lahore'],
      ['completion_date', 'completionYear', 2021, 2022],
      ['completion_date', 'completionMonth', null, 6],
      ['grade', 'gradingScheme', 'percentage', 'cgpa'],
      ['grade', 'gradeValue', 70, 3.21],
      ['grade', 'gradeScale', 100, 4],
    ]);
    expect(out.changes.find((c) => c.field === 'completionYear')?.confidence).toBe('medium');
    expect(out.skipped).toEqual([]);
    expect(groupChanges(out.changes).map((g) => g.group)).toEqual(['awarding_body', 'completion_date', 'grade']);
    // Half a group is refused: the scheme without its value and scale.
    expect(missingFromGroups(out.changes, new Set(['grading_scheme'])).sort()).toEqual(['grade_scale', 'grade_value']);
    expect(missingFromGroups(out.changes, new Set(['grading_scheme', 'grade_value', 'grade_scale']))).toEqual([]);
  });

  it('skips values that do not fit the profile and does nothing without a link', () => {
    const out = proposeProfileChanges(
      [field('grade_value', 'A+'), field('completion_date', 'Summer 2022'), field('grading_scheme', 'stars')],
      'transcript',
      { target: 'education_record', record },
    );
    expect(out.changes).toEqual([]);
    expect(out.skipped.map((s) => s.sourceKey).sort()).toEqual(['completion_date', 'grade_value', 'grading_scheme']);
    // No scheme read → the grade cannot be copied on its own (it would land under the wrong scheme).
    const noScheme = proposeProfileChanges([field('grade_value', '3.21'), field('grade_scale', '4.00')], 'transcript', {
      target: 'education_record',
      record,
    });
    expect(noScheme.changes).toEqual([]);
    expect(noScheme.skipped).toHaveLength(2);
    // A division printed on a CGPA transcript is not a profile field for that scheme.
    const cgpaWithDivision = proposeProfileChanges(
      [field('grading_scheme', 'cgpa'), field('grade_value', '3.5'), field('grade_scale', '4'), field('division', 'First')],
      'transcript',
      { target: 'education_record', record },
    );
    expect(cgpaWithDivision.changes.map((c) => c.field)).toEqual(['gradingScheme', 'gradeValue', 'gradeScale']);
    expect(cgpaWithDivision.skipped[0]?.sourceKey).toBe('division');
    // A year-only date does not keep a month the document does not state.
    const yearOnly = proposeProfileChanges([field('completion_date', '2023')], 'transcript', {
      target: 'education_record',
      record: { ...record, completionMonth: 5 },
    });
    expect(yearOnly.changes).toEqual([]);
    expect(yearOnly.skipped[0]?.reason).toMatch(/only a year/);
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
    expect(out.changes.map((c) => [c.group, c.field, c.proposed])).toEqual([
      ['overall', 'overall', 7],
      ['overall', 'status', 'taken'],
      ['writing', 'writing', 6.5],
    ]);
    const parsed = testScoreInputSchema.safeParse(mergeTestScoreChanges(score, out.changes));
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ status: 'taken', overall: 7, subscores: { writing: 6.5 } });
    for (const c of out.changes) expect(changeWasWritten(c, parsed.data as Record<string, unknown>)).toBe(true);
  });
});
