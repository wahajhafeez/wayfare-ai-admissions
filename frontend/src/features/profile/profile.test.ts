import { educationRecordInputSchema, profilePlansInputSchema, testScoreInputSchema } from '@wayfare/shared';
import { describe, expect, it } from 'vitest';
import { fieldErrorsFromZod, validateForApi } from '@/lib/forms/form-state';
import { educationRecordFromForm, plansFromForm, testScoreFromForm } from './form-data';
import { formatGrade } from './labels';

const fd = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

describe('profile form parsing', () => {
  it('builds a valid education record from form fields, skipping blank subject rows', () => {
    const raw = educationRecordFromForm(
      fd([
        ['level', 'a_level'], ['status', 'completed'], ['institution', 'Beaconhouse'],
        ['awardingBody', 'Cambridge (CAIE)'], ['gradingScheme', 'letter_grades'], ['completionYear', '2021'],
        ['subjectName', 'Mathematics'], ['subjectGrade', 'A*'],
        ['subjectName', 'Physics'], ['subjectGrade', 'A'],
        ['subjectName', ''], ['subjectGrade', ''],
      ]),
    );
    const parsed = educationRecordInputSchema.parse(raw);
    expect(parsed.subjects).toEqual([{ name: 'Mathematics', grade: 'A*' }, { name: 'Physics', grade: 'A' }]);
  });

  it('turns non-numeric input into a field error rather than a crash', () => {
    const raw = educationRecordFromForm(
      fd([
        ['level', 'bachelor'], ['status', 'completed'], ['institution', 'X'], ['awardingBody', 'X'],
        ['gradingScheme', 'cgpa'], ['gradeValue', 'three'], ['gradeScale', '4'], ['completionYear', '2022'],
      ]),
    );
    const result = educationRecordInputSchema.safeParse(raw);
    expect(result.success).toBe(false);
    expect(fieldErrorsFromZod(result.error!).gradeValue).toBe('Enter a number');
  });

  it('maps section scores with dotted field names', () => {
    const raw = testScoreFromForm(
      fd([['test', 'ielts_academic'], ['status', 'taken'], ['overall', '7'], ['subscores.writing', '9.5'], ['testDate', '2026-08-01']]),
    );
    const result = testScoreInputSchema.safeParse(raw);
    expect(fieldErrorsFromZod(result.error!)['subscores.writing']).toMatch(/between 0 and 9/);
  });
});

describe('formatGrade', () => {
  const base = { gradeValue: null, gradeScale: null, division: null, subjects: [] };
  it('shows grades as the document states them', () => {
    expect(formatGrade({ ...base, gradingScheme: 'cgpa', gradeValue: 3.2, gradeScale: 4 })).toBe('CGPA 3.20 / 4.00');
    expect(formatGrade({ ...base, gradingScheme: 'marks', gradeValue: 1012, gradeScale: 1100 })).toBe('1012 / 1100 marks');
    expect(formatGrade({ ...base, gradingScheme: 'percentage', gradeValue: 78.5 })).toBe('78.5%');
    expect(formatGrade({ ...base, gradingScheme: 'division', division: 'first' })).toBe('First division');
  });
});

// Regression (found in the T4 live test): actions sent the schema's *output* (`division: null`,
// `fieldOfStudy: null`…) and the API, which parses with the same schema, rejected it with 400.
describe('what profile actions send to the API', () => {
  const acceptedByApi = (schema: Parameters<typeof validateForApi>[0], input: Record<string, unknown>) => {
    const checked = validateForApi(schema, input);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect(schema.safeParse(checked.body).success).toBe(true);
  };

  it('a CGPA bachelor with no field of study or division is accepted as sent', () => {
    acceptedByApi(
      educationRecordInputSchema,
      educationRecordFromForm(
        fd([
          ['level', 'bachelor'], ['status', 'completed'], ['institution', 'Example University'],
          ['awardingBody', 'Example University'], ['durationYears', '4'], ['gradingScheme', 'cgpa'],
          ['gradeValue', '3.42'], ['gradeScale', '4'], ['completionYear', '2025'], ['completionMonth', '7'],
          ['subjectName', ''], ['subjectGrade', ''],
        ]),
      ),
    );
  });

  it('a booked English test without scores is accepted as sent', () => {
    acceptedByApi(
      testScoreInputSchema,
      testScoreFromForm(fd([['test', 'ielts_academic'], ['status', 'booked'], ['testDate', '2027-01-15']])),
    );
  });

  it('plans are accepted as sent', () => {
    acceptedByApi(
      profilePlansInputSchema,
      plansFromForm(
        fd([['targetDegreeLevel', 'master'], ['destinationCountries', 'DE'], ['targetIntakeYear', '2027'], ['targetIntakeSeason', 'autumn']]),
      ),
    );
  });

  it('returns field errors instead of a body when input is invalid', () => {
    const checked = validateForApi(educationRecordInputSchema, educationRecordFromForm(fd([['level', 'bachelor']])));
    expect(checked.ok).toBe(false);
  });
});
