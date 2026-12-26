import { describe, expect, it } from 'vitest';
import { educationRecordInputSchema, profilePlansInputSchema, testScoreInputSchema } from './index.js';

const base = {
  level: 'bachelor',
  status: 'completed',
  institution: 'COMSATS University Islamabad',
  awardingBody: 'COMSATS University Islamabad',
  fieldOfStudy: 'Computer Science',
  durationYears: 4,
  completionYear: 2022,
} as const;

describe('education record contract', () => {
  it('keeps CGPA exactly as reported (no conversion)', () => {
    const r = educationRecordInputSchema.parse({ ...base, gradingScheme: 'cgpa', gradeValue: 3.21, gradeScale: 4 });
    expect(r).toMatchObject({ gradeValue: 3.21, gradeScale: 4, division: null });
  });

  it('rejects a CGPA above its scale', () => {
    const res = educationRecordInputSchema.safeParse({ ...base, gradingScheme: 'cgpa', gradeValue: 4.2, gradeScale: 4 });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(['gradeValue']);
  });

  it('stores board marks as obtained / total', () => {
    const r = educationRecordInputSchema.parse({
      ...base,
      level: 'hssc',
      awardingBody: 'BISE Lahore',
      gradingScheme: 'marks',
      gradeValue: 1012,
      gradeScale: 1100,
      durationYears: 2,
    });
    expect(r).toMatchObject({ gradeValue: 1012, gradeScale: 1100, durationYears: null });
  });

  it('forces percentage scale to 100 and clears unrelated fields', () => {
    const r = educationRecordInputSchema.parse({
      ...base,
      gradingScheme: 'percentage',
      gradeValue: 78.5,
      gradeScale: 4,
      division: 'first',
    });
    expect(r).toMatchObject({ gradeValue: 78.5, gradeScale: 100, division: null });
  });

  it('requires a grade per subject for letter grades', () => {
    const missing = educationRecordInputSchema.safeParse({
      ...base,
      level: 'a_level',
      gradingScheme: 'letter_grades',
      subjects: [{ name: 'Mathematics', grade: 'A' }, { name: 'Physics' }],
    });
    expect(missing.success).toBe(false);
  });

  it('rejects a completed qualification in the future', () => {
    const res = educationRecordInputSchema.safeParse({
      ...base,
      gradingScheme: 'division',
      division: 'first',
      completionYear: new Date().getUTCFullYear() + 1,
    });
    expect(res.success).toBe(false);
  });
});

describe('English test contract', () => {
  it('accepts IELTS half bands and rejects off-step scores', () => {
    expect(
      testScoreInputSchema.safeParse({ test: 'ielts_academic', status: 'taken', overall: 6.5, testDate: '2026-09-01' }).success,
    ).toBe(true);
    expect(
      testScoreInputSchema.safeParse({ test: 'ielts_academic', status: 'taken', overall: 6.3, testDate: '2026-09-01' }).success,
    ).toBe(false);
  });

  it('accepts TOEFL iBT on the scale its test date implies, never across scales', () => {
    const taken = (overall: number, testDate: string, subscores?: Record<string, number>) =>
      testScoreInputSchema.safeParse({ test: 'toefl_ibt', status: 'taken', overall, testDate, subscores });
    // From 21 Jan 2026: 1–6 in half points, sections too.
    expect(taken(4.5, '2026-03-02', { writing: 4 }).success).toBe(true);
    expect(taken(100, '2026-03-02').success).toBe(false);
    expect(taken(4.25, '2026-03-02').success).toBe(false);
    expect(taken(4.5, '2026-03-02', { writing: 22 }).success).toBe(false);
    // Before: 0–120, sections 0–30.
    expect(taken(100, '2025-11-30', { writing: 22 }).success).toBe(true);
    expect(taken(4.5, '2025-11-30').success).toBe(false);
    expect(taken(100, '2025-11-30', { writing: 4.5 }).success).toBe(false); // sections are whole points on 0–30
  });

  it('drops scores for booked or planned tests', () => {
    const s = testScoreInputSchema.parse({ test: 'toefl_ibt', status: 'booked', overall: 100, testDate: '2027-01-10' });
    expect(s.overall).toBeNull();
  });

  it('needs a date once a test is booked', () => {
    expect(testScoreInputSchema.safeParse({ test: 'pte_academic', status: 'booked' }).success).toBe(false);
    expect(testScoreInputSchema.safeParse({ test: 'pte_academic', status: 'planned' }).success).toBe(true);
  });
});

describe('plans contract', () => {
  it('requires unique destinations within the supported list', () => {
    const year = new Date().getUTCFullYear() + 1;
    const ok = { targetDegreeLevel: 'master', destinationCountries: ['DE', 'NL'], targetIntakeYear: year, targetIntakeSeason: 'autumn' };
    expect(profilePlansInputSchema.safeParse(ok).success).toBe(true);
    expect(profilePlansInputSchema.safeParse({ ...ok, destinationCountries: ['DE', 'DE'] }).success).toBe(false);
    expect(profilePlansInputSchema.safeParse({ ...ok, destinationCountries: ['US'] }).success).toBe(false);
  });
});
