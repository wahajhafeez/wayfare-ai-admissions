import { z } from 'zod';

// ─── Plans ─────────────────────────────────────────────────────────────────────

export const NATIONALITIES = ['PK'] as const; // MVP: Pakistani applicants only (PDF §1)
export const DEGREE_LEVELS = ['bachelor', 'master', 'phd'] as const;
export const INTAKE_SEASONS = ['spring', 'autumn'] as const;

/**
 * Destinations a student can express interest in. Only SUPPORTED_DESTINATIONS have verified
 * program data in the MVP; the rest are recorded as demand signal and shown as "not covered yet".
 */
export const DESTINATION_COUNTRIES = [
  'DE', 'NL', 'AT', 'BE', 'CH', 'CZ', 'DK', 'ES', 'FI', 'FR', 'HU', 'IE', 'IT', 'NO', 'PL', 'PT', 'SE',
] as const;
export const SUPPORTED_DESTINATIONS = ['DE', 'NL'] as const satisfies readonly DestinationCountry[];

export const degreeLevelSchema = z.enum(DEGREE_LEVELS);
export const intakeSeasonSchema = z.enum(INTAKE_SEASONS);
export const destinationCountrySchema = z.enum(DESTINATION_COUNTRIES);
export type DegreeLevel = z.infer<typeof degreeLevelSchema>;
export type IntakeSeason = z.infer<typeof intakeSeasonSchema>;
export type DestinationCountry = (typeof DESTINATION_COUNTRIES)[number];

const currentYear = () => new Date().getUTCFullYear();

export const profilePlansInputSchema = z.object({
  targetDegreeLevel: degreeLevelSchema,
  destinationCountries: z
    .array(destinationCountrySchema)
    .min(1, { message: 'Choose at least one country' })
    .max(5, { message: 'Choose up to 5 countries' })
    .refine((list) => new Set(list).size === list.length, { message: 'Countries must be unique' }),
  targetIntakeYear: z
    .number({ error: 'Choose a year' })
    .int()
    .refine((y) => y >= currentYear() && y <= currentYear() + 4, {
      message: 'Choose a year within the next 4 years',
    }),
  targetIntakeSeason: intakeSeasonSchema,
});
export type ProfilePlansInput = z.infer<typeof profilePlansInputSchema>;

export const profileSchema = z.object({
  nationality: z.enum(NATIONALITIES),
  targetDegreeLevel: degreeLevelSchema.nullable(),
  destinationCountries: z.array(destinationCountrySchema),
  targetIntakeYear: z.number().int().nullable(),
  targetIntakeSeason: intakeSeasonSchema.nullable(),
});
export type Profile = z.infer<typeof profileSchema>;

// ─── Education records ─────────────────────────────────────────────────────────

/** Pakistani + Cambridge/Edexcel pathways. Board/awarding body is free text until attestation rules (T8). */
export const EDUCATION_LEVELS = [
  'matric', 'o_level', 'hssc', 'a_level', 'diploma', 'bachelor', 'master', 'phd',
] as const;
export const EDUCATION_STATUSES = ['completed', 'in_progress'] as const;

/**
 * Grades are stored exactly as the student's documents state them — never converted.
 * Conversion (e.g. to the German scale) belongs to matching and needs a sourced formula.
 */
export const GRADING_SCHEMES = ['cgpa', 'percentage', 'marks', 'division', 'letter_grades'] as const;
export const DIVISIONS = ['first', 'second', 'third'] as const;

export const educationLevelSchema = z.enum(EDUCATION_LEVELS);
export const gradingSchemeSchema = z.enum(GRADING_SCHEMES);
export type EducationLevel = z.infer<typeof educationLevelSchema>;
export type GradingScheme = z.infer<typeof gradingSchemeSchema>;

export const MAX_EDUCATION_RECORDS = 10;
const LEVELS_WITH_DURATION: readonly EducationLevel[] = ['diploma', 'bachelor', 'master'];

export const subjectSchema = z.object({
  name: z.string().trim().min(1, { message: 'Enter the subject' }).max(100),
  grade: z.string().trim().max(20).optional(),
});
export type Subject = z.infer<typeof subjectSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const educationRecordInputSchema = z
  .object({
    level: educationLevelSchema,
    status: z.enum(EDUCATION_STATUSES),
    institution: z.string().trim().min(1, { message: 'Enter the school, college or university' }).max(200),
    /** Board or degree-awarding body, e.g. "BISE Lahore", "FBISE", "Cambridge (CAIE)", "University of the Punjab". */
    awardingBody: z.string().trim().min(1, { message: 'Enter the board or awarding body' }).max(200),
    fieldOfStudy: optionalText(120),
    /** Programme length, e.g. 2-year BA/BSc vs 4-year BS — matters for master's eligibility later. */
    durationYears: z.number({ error: 'Enter a number' }).int().min(1).max(7).optional(),
    gradingScheme: gradingSchemeSchema,
    gradeValue: z.number({ error: 'Enter a number' }).min(0).max(100_000).optional(),
    gradeScale: z.number({ error: 'Enter a number' }).positive().max(100_000).optional(),
    division: z.enum(DIVISIONS).optional(),
    subjects: z.array(subjectSchema).max(30).default([]),
    completionYear: z.number({ error: 'Enter a year' }).int().min(1970).max(2040),
    completionMonth: z.number({ error: 'Enter a month' }).int().min(1).max(12).optional(),
  })
  .superRefine((r, ctx) => {
    const need = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });

    switch (r.gradingScheme) {
      case 'cgpa':
        if (r.gradeValue === undefined) need('gradeValue', 'Enter your CGPA');
        if (r.gradeScale === undefined) need('gradeScale', 'Enter the scale, e.g. 4.00');
        else if (r.gradeScale > 10) need('gradeScale', 'CGPA scales are usually 4, 5 or 10');
        break;
      case 'percentage':
        if (r.gradeValue === undefined) need('gradeValue', 'Enter your percentage');
        else if (r.gradeValue > 100) need('gradeValue', 'A percentage can’t be above 100');
        break;
      case 'marks':
        if (r.gradeValue === undefined) need('gradeValue', 'Enter marks obtained');
        if (r.gradeScale === undefined) need('gradeScale', 'Enter total marks');
        break;
      case 'division':
        if (!r.division) need('division', 'Choose your division');
        break;
      case 'letter_grades':
        if (r.subjects.length === 0 || r.subjects.some((s) => !s.grade)) {
          need('subjects', 'Add each subject with its grade');
        }
        break;
    }
    if (
      (r.gradingScheme === 'cgpa' || r.gradingScheme === 'marks') &&
      r.gradeValue !== undefined &&
      r.gradeScale !== undefined &&
      r.gradeValue > r.gradeScale
    ) {
      need('gradeValue', 'Can’t be higher than the scale or total');
    }
    if (r.status === 'completed' && r.completionYear > currentYear()) {
      need('completionYear', 'A completed qualification can’t finish in the future');
    }
  })
  // Normalize: keep only the fields that belong to the chosen scheme/level.
  .transform((r) => {
    const usesValue = r.gradingScheme === 'cgpa' || r.gradingScheme === 'percentage' || r.gradingScheme === 'marks';
    return {
      level: r.level,
      status: r.status,
      institution: r.institution,
      awardingBody: r.awardingBody,
      fieldOfStudy: r.fieldOfStudy,
      durationYears: LEVELS_WITH_DURATION.includes(r.level) ? (r.durationYears ?? null) : null,
      gradingScheme: r.gradingScheme,
      gradeValue: usesValue ? (r.gradeValue ?? null) : null,
      gradeScale:
        r.gradingScheme === 'percentage' ? 100 : usesValue ? (r.gradeScale ?? null) : null,
      division: r.gradingScheme === 'division' ? (r.division ?? null) : null,
      subjects: r.subjects.map((s) => ({ name: s.name, ...(s.grade ? { grade: s.grade } : {}) })),
      completionYear: r.completionYear,
      completionMonth: r.completionMonth ?? null,
    };
  });
export type EducationRecordInput = z.input<typeof educationRecordInputSchema>;
export type EducationRecordData = z.output<typeof educationRecordInputSchema>;

export const educationRecordSchema = z.object({
  id: z.uuid(),
  level: educationLevelSchema,
  status: z.enum(EDUCATION_STATUSES),
  institution: z.string(),
  awardingBody: z.string(),
  fieldOfStudy: z.string().nullable(),
  durationYears: z.number().int().nullable(),
  gradingScheme: gradingSchemeSchema,
  gradeValue: z.number().nullable(),
  gradeScale: z.number().nullable(),
  division: z.enum(DIVISIONS).nullable(),
  subjects: z.array(subjectSchema),
  completionYear: z.number().int(),
  completionMonth: z.number().int().nullable(),
});
export type EducationRecord = z.infer<typeof educationRecordSchema>;

// ─── English tests ─────────────────────────────────────────────────────────────

export const ENGLISH_TESTS = ['ielts_academic', 'toefl_ibt', 'pte_academic', 'duolingo'] as const;
export const TEST_STATUSES = ['taken', 'booked', 'planned'] as const;
export const MAX_TEST_SCORES = 5;

export const englishTestSchema = z.enum(ENGLISH_TESTS);
export type EnglishTest = z.infer<typeof englishTestSchema>;

/** Score bands per test format (validation only — not admission requirements). */
export const TEST_SCORE_RULES: Record<
  EnglishTest,
  { min: number; max: number; step: number; sub?: { min: number; max: number; step: number } }
> = {
  ielts_academic: { min: 0, max: 9, step: 0.5, sub: { min: 0, max: 9, step: 0.5 } },
  toefl_ibt: { min: 0, max: 120, step: 1, sub: { min: 0, max: 30, step: 1 } },
  pte_academic: { min: 10, max: 90, step: 1, sub: { min: 10, max: 90, step: 1 } },
  duolingo: { min: 10, max: 160, step: 5 },
};

export const SUBSCORE_KEYS = ['listening', 'reading', 'writing', 'speaking'] as const;
export type SubscoreKey = (typeof SUBSCORE_KEYS)[number];
const subscoresSchema = z.object({
  listening: z.number({ error: 'Enter a number' }).optional(),
  reading: z.number({ error: 'Enter a number' }).optional(),
  writing: z.number({ error: 'Enter a number' }).optional(),
  speaking: z.number({ error: 'Enter a number' }).optional(),
});

const isoDate = z.iso.date({ message: 'Enter a valid date' });
const onStep = (value: number, step: number) => Math.abs(value / step - Math.round(value / step)) < 1e-9;

export const testScoreInputSchema = z
  .object({
    test: englishTestSchema,
    status: z.enum(TEST_STATUSES),
    overall: z.number({ error: 'Enter a number' }).optional(),
    subscores: subscoresSchema.optional(),
    testDate: isoDate.optional(),
  })
  .superRefine((s, ctx) => {
    const rules = TEST_SCORE_RULES[s.test];
    const inBand = (v: number, r: { min: number; max: number; step: number }) =>
      v >= r.min && v <= r.max && onStep(v, r.step);

    if (s.status === 'taken') {
      if (s.overall === undefined) ctx.addIssue({ code: 'custom', path: ['overall'], message: 'Enter your overall score' });
      else if (!inBand(s.overall, rules)) {
        ctx.addIssue({
          code: 'custom',
          path: ['overall'],
          message: `Must be between ${rules.min} and ${rules.max} in steps of ${rules.step}`,
        });
      }
      for (const key of SUBSCORE_KEYS) {
        const v = s.subscores?.[key];
        if (v === undefined) continue;
        if (!rules.sub || !inBand(v, rules.sub)) {
          ctx.addIssue({
            code: 'custom',
            path: ['subscores', key],
            message: rules.sub
              ? `Must be between ${rules.sub.min} and ${rules.sub.max}`
              : 'This test has no section scores here',
          });
        }
      }
    }
    if ((s.status === 'taken' || s.status === 'booked') && !s.testDate) {
      ctx.addIssue({ code: 'custom', path: ['testDate'], message: 'Enter the test date' });
    }
  })
  .transform((s) => {
    const taken = s.status === 'taken';
    const subs = taken && TEST_SCORE_RULES[s.test].sub ? s.subscores : undefined;
    const cleanSubs = subs
      ? Object.fromEntries(SUBSCORE_KEYS.flatMap((k) => (subs[k] === undefined ? [] : [[k, subs[k]]])))
      : {};
    return {
      test: s.test,
      status: s.status,
      overall: taken ? (s.overall ?? null) : null,
      subscores: Object.keys(cleanSubs).length ? (cleanSubs as Partial<Record<SubscoreKey, number>>) : null,
      testDate: s.testDate ?? null,
    };
  });
export type TestScoreInput = z.input<typeof testScoreInputSchema>;
export type TestScoreData = z.output<typeof testScoreInputSchema>;

export const testScoreSchema = z.object({
  id: z.uuid(),
  test: englishTestSchema,
  status: z.enum(TEST_STATUSES),
  overall: z.number().nullable(),
  subscores: z.partialRecord(z.enum(SUBSCORE_KEYS), z.number()).nullable(),
  testDate: z.iso.date().nullable(),
});
export type TestScore = z.infer<typeof testScoreSchema>;

// ─── Completeness (computed by the API) ───────────────────────────────────────

export const COMPLETENESS_ITEMS = [
  'plans',
  'secondary_education',
  'higher_secondary_education',
  'prerequisite_degree',
  'english_test',
  'academic_documents',
  'english_test_report',
  'passport_document',
] as const;
export type CompletenessItemKey = (typeof COMPLETENESS_ITEMS)[number];

export const completenessSchema = z.object({
  /** Share of applicable checklist items done. Describes the profile, never admission odds. */
  percent: z.number().int().min(0).max(100),
  items: z.array(z.object({ key: z.enum(COMPLETENESS_ITEMS), done: z.boolean() })),
});
export type Completeness = z.infer<typeof completenessSchema>;

export const profileResponseSchema = z.object({
  profile: profileSchema,
  educationRecords: z.array(educationRecordSchema),
  testScores: z.array(testScoreSchema),
  completeness: completenessSchema,
});
export type ProfileResponse = z.infer<typeof profileResponseSchema>;
