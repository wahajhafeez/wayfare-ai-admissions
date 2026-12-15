import type {
  EducationRecord,
  LanguageRequirement,
  Profile,
  ProgramDetail,
  Requirement,
  SourceRef,
  TestScore,
} from '@wayfare/shared';
import {
  bucketFor,
  checkEnglish,
  checkRule,
  evaluateProgram,
  intakeDeadlines,
  missingForMatching,
  type StudentFacts,
} from './matcher.js';

const source = (over: Partial<SourceRef> = {}): SourceRef => ({
  id: '01a21400-0000-7000-8000-000000000001',
  url: 'https://example.nl',
  title: 'Admissions',
  type: 'official_university',
  confidence: 'high',
  status: 'active',
  lastVerifiedAt: '2026-11-01T00:00:00.000Z',
  nextVerificationDue: '2026-12-01T00:00:00.000Z',
  isStale: false,
  hasConflict: false,
  ...over,
});
const bachelor = (over: Partial<EducationRecord> = {}): EducationRecord => ({
  id: '01a21400-0000-7000-8000-0000000000b1',
  level: 'bachelor',
  status: 'completed',
  institution: 'X',
  awardingBody: 'X',
  fieldOfStudy: 'Computer Science',
  durationYears: 4,
  gradingScheme: 'cgpa',
  gradeValue: 3.21,
  gradeScale: 4,
  division: null,
  subjects: [],
  completionYear: 2022,
  completionMonth: 6,
  ...over,
});
const ielts = (
  overall: number,
  subs: Record<string, number> = {},
): TestScore => ({
  id: '01a21400-0000-7000-8000-0000000000c1',
  test: 'ielts_academic',
  status: 'taken',
  overall,
  subscores: subs,
  testDate: '2026-05-01',
});
const langReq = (
  over: Partial<LanguageRequirement> = {},
): LanguageRequirement => ({
  id: '01a21400-0000-7000-8000-0000000000d1',
  test: 'ielts_academic',
  minOverall: 6.5,
  minSubscores: { writing: 6 },
  waiverConditions: null,
  source: source(),
  ...over,
});

describe('matcher', () => {
  it('compares grades only on the same scheme and scale — never converting', () => {
    const rule = {
      type: 'min_grade',
      scheme: 'cgpa',
      minValue: 3,
      scale: 4,
    } as const;
    expect(checkRule(rule, bachelor()).verdict).toBe('meets');
    expect(checkRule(rule, bachelor({ gradeValue: 2.8 })).verdict).toBe(
      'does_not_meet',
    );
    expect(
      checkRule(rule, bachelor({ gradeScale: 5, gradeValue: 4 })).verdict,
    ).toBe('uncertain');
    expect(
      checkRule(
        rule,
        bachelor({
          gradingScheme: 'percentage',
          gradeValue: 80,
          gradeScale: 100,
        }),
      ).reason,
    ).toMatch(/never converts/);
    expect(checkRule(rule, bachelor({ status: 'in_progress' })).verdict).toBe(
      'uncertain',
    );
  });

  it('checks degree level, subject and programme length', () => {
    expect(
      checkRule({ type: 'degree_level', minLevel: 'bachelor' }, bachelor())
        .verdict,
    ).toBe('meets');
    expect(
      checkRule(
        {
          type: 'subject',
          acceptedFields: ['Computer Science', 'Informatics'],
        },
        bachelor(),
      ).verdict,
    ).toBe('meets');
    // A subject not on the list is a question for the university, not a "no".
    expect(
      checkRule(
        { type: 'subject', acceptedFields: ['Mechanical Engineering'] },
        bachelor(),
      ).verdict,
    ).toBe('uncertain');
    expect(
      checkRule(
        { type: 'min_duration', minYears: 4 },
        bachelor({ durationYears: 2 }),
      ).verdict,
    ).toBe('does_not_meet');
    expect(checkRule({ type: 'min_duration', minYears: 4 }, null).verdict).toBe(
      'uncertain',
    );
  });

  it('checks English against the same test only, with section minimums', () => {
    expect(
      checkEnglish([langReq()], [ielts(7, { writing: 6.5 })])?.verdict,
    ).toBe('meets');
    expect(
      checkEnglish([langReq()], [ielts(7, { writing: 5.5 })])?.reason,
    ).toMatch(/writing 5.5 \(needs 6\)/);
    expect(checkEnglish([langReq()], [ielts(7)])?.verdict).toBe('uncertain'); // section score missing
    expect(checkEnglish([langReq()], [])?.verdict).toBe('does_not_meet');
    expect(
      checkEnglish(
        [langReq({ waiverConditions: 'Degree taught in English' })],
        [],
      )?.verdict,
    ).toBe('uncertain');
    const toefl = { ...ielts(100), test: 'toefl_ibt' as const };
    expect(checkEnglish([langReq()], [toefl])?.reason).toMatch(
      /doesn't convert between tests/,
    );
    // TOEFL moved to a 1–6 band scale in 2026: never compare across scales.
    expect(
      checkEnglish(
        [langReq({ test: 'toefl_ibt', minOverall: 5, minSubscores: null })],
        [{ ...toefl, overall: 100 }],
      )?.verdict,
    ).toBe('uncertain');
  });

  it('turns conflicts into "uncertain" and buckets without any score', () => {
    const req = (over: Partial<Requirement> = {}): Requirement => ({
      id: '01a21400-0000-7000-8000-0000000000e1',
      kind: 'min_grade',
      description: 'CGPA of at least 75% of the scale maximum',
      isMandatory: true,
      rule: { type: 'min_grade', scheme: 'cgpa', minValue: 3, scale: 4 },
      source: source(),
      ...over,
    });
    const program = {
      requirements: [req()],
      languageRequirements: [langReq()],
    } as unknown as ProgramDetail;
    const facts: StudentFacts = {
      profile: {
        nationality: 'PK',
        targetDegreeLevel: 'master',
        destinationCountries: ['NL'],
        targetIntakeYear: 2027,
        targetIntakeSeason: 'autumn',
      },
      educationRecords: [bachelor()],
      testScores: [ielts(7, { writing: 6.5 })],
    };
    const items = evaluateProgram(facts, program);
    expect(items.map((i) => i.verdict)).toEqual(['meets', 'meets']);
    expect(bucketFor(items)).toBe('highly_compatible');

    const conflicted = evaluateProgram(facts, {
      ...program,
      requirements: [req({ source: source({ hasConflict: true }) })],
    });
    expect(conflicted[0]?.verdict).toBe('uncertain');
    expect(conflicted[0]?.reason).toMatch(/^Conflicting information found/);
    expect(bucketFor(conflicted)).toBe('potentially_compatible');

    const noRule = evaluateProgram(facts, {
      ...program,
      requirements: [req({ rule: null })],
    });
    expect(noRule[0]?.verdict).toBe('uncertain');
    expect(bucketFor([])).toBe('potentially_compatible');
    expect(JSON.stringify(items)).not.toMatch(/score"|percent|chance|probab/i);
    expect(missingForMatching({ ...facts, educationRecords: [] })).toEqual([
      "Your bachelor's degree",
    ]);
  });

  it('finds the next application deadline for the student’s intake', () => {
    const d = (dueOn: string, intakeYear = 2027) =>
      ({
        id: dueOn,
        kind: 'application',
        intakeSeason: 'autumn',
        intakeYear,
        dueOn,
        appliesTo: null,
        timezone: 'Europe/Amsterdam',
        source: source(),
      }) as const;
    const profile: Profile = {
      nationality: 'PK',
      targetDegreeLevel: 'master',
      destinationCountries: ['NL'],
      targetIntakeYear: 2027,
      targetIntakeSeason: 'autumn',
    };
    expect(
      intakeDeadlines(
        [d('2027-01-15'), d('2027-04-01'), d('2026-01-15', 2026)],
        profile,
        '2026-12-01',
      ).next?.dueOn,
    ).toBe('2027-01-15');
    expect(intakeDeadlines([d('2027-01-15')], profile, '2027-02-01')).toEqual({
      next: null,
      allPassed: true,
    });
  });
});
