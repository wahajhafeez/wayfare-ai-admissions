import {
  DEGREE_LEVELS,
  DIVISIONS,
  EDUCATION_LEVELS,
  EDUCATION_STATUSES,
  ENGLISH_TESTS,
  GRADING_SCHEMES,
  INTAKE_SEASONS,
  TEST_STATUSES,
  type SubscoreKey,
  type Subject,
} from '@wayfare/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  char,
  date,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { createdAt, id, updatedAt } from './columns.js';

export const degreeLevel = pgEnum('degree_level', DEGREE_LEVELS);
export const intakeSeason = pgEnum('intake_season', INTAKE_SEASONS);
export const educationLevel = pgEnum('education_level', EDUCATION_LEVELS);
export const educationStatus = pgEnum('education_status', EDUCATION_STATUSES);
export const gradingScheme = pgEnum('grading_scheme', GRADING_SCHEMES);
export const division = pgEnum('division', DIVISIONS);
export const englishTest = pgEnum('english_test', ENGLISH_TESTS);
export const testStatus = pgEnum('test_status', TEST_STATUSES);

/** One per student. Created lazily on the first save of plans or any record. */
export const profiles = pgTable(
  'profiles',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    nationality: char('nationality', { length: 2 }).notNull().default('PK'),
    targetDegreeLevel: degreeLevel('target_degree_level'),
    /** ISO 3166-1 alpha-2; joins to countries.iso2 once the catalog exists (T5). */
    destinationCountries: text('destination_countries')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    targetIntakeYear: smallint('target_intake_year'),
    targetIntakeSeason: intakeSeason('target_intake_season'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('profiles_user_id_key').on(t.userId)],
);

/** Qualifications with grades exactly as stated on the student's documents. */
export const educationRecords = pgTable(
  'education_records',
  {
    id: id(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    level: educationLevel('level').notNull(),
    status: educationStatus('status').notNull(),
    institution: text('institution').notNull(),
    awardingBody: text('awarding_body').notNull(),
    fieldOfStudy: text('field_of_study'),
    durationYears: smallint('duration_years'),
    gradingScheme: gradingScheme('grading_scheme').notNull(),
    gradeValue: numeric('grade_value', {
      precision: 9,
      scale: 2,
      mode: 'number',
    }),
    gradeScale: numeric('grade_scale', {
      precision: 9,
      scale: 2,
      mode: 'number',
    }),
    division: division('division'),
    subjects: jsonb('subjects').$type<Subject[]>().notNull().default([]),
    completionYear: smallint('completion_year').notNull(),
    completionMonth: smallint('completion_month'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('education_records_profile_id_idx').on(t.profileId),
    check(
      'education_records_grade_within_scale',
      sql`${t.gradeValue} is null or ${t.gradeScale} is null or ${t.gradeValue} <= ${t.gradeScale}`,
    ),
    check(
      'education_records_completion_month_range',
      sql`${t.completionMonth} is null or ${t.completionMonth} between 1 and 12`,
    ),
  ],
);

export const testScores = pgTable(
  'test_scores',
  {
    id: id(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    test: englishTest('test').notNull(),
    status: testStatus('status').notNull(),
    overall: numeric('overall', { precision: 5, scale: 1, mode: 'number' }),
    subscores: jsonb('subscores').$type<Partial<Record<SubscoreKey, number>>>(),
    testDate: date('test_date', { mode: 'string' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('test_scores_profile_id_idx').on(t.profileId),
    check(
      'test_scores_overall_only_when_taken',
      sql`${t.status} = 'taken' or ${t.overall} is null`,
    ),
  ],
);

export type ProfileRow = typeof profiles.$inferSelect;
export type EducationRecordRow = typeof educationRecords.$inferSelect;
export type TestScoreRow = typeof testScores.$inferSelect;
