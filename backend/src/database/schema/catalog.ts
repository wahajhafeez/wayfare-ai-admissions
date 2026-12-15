import {
  DEADLINE_KINDS,
  INSTRUCTION_LANGUAGES,
  PORTAL_TYPES,
  PROGRAM_STATUSES,
  REQUIREMENT_KINDS,
  TUITION_PERIODS,
  type RequirementRule,
  type SubscoreKey,
} from '@wayfare/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from './columns.js';
import { degreeLevel, englishTest, intakeSeason } from './profile.js';
import { sources } from './verification.js';

export const portalType = pgEnum('portal_type', PORTAL_TYPES);
export const programStatus = pgEnum('program_status', PROGRAM_STATUSES);
export const instructionLanguage = pgEnum(
  'instruction_language',
  INSTRUCTION_LANGUAGES,
);
export const tuitionPeriod = pgEnum('tuition_period', TUITION_PERIODS);
export const requirementKind = pgEnum('requirement_kind', REQUIREMENT_KINDS);
export const deadlineKind = pgEnum('deadline_kind', DEADLINE_KINDS);

// Fact-bearing tables (🔗 in docs/DATABASE_SCHEMA.md) cite a source; it can't be deleted while cited.
const sourceId = () =>
  uuid('source_id')
    .notNull()
    .references(() => sources.id, { onDelete: 'restrict' });

/** Reference data, seeded by the T5 migration (D7: DE + NL). Not fact-bearing. */
export const countries = pgTable(
  'countries',
  {
    id: id(),
    iso2: char('iso2', { length: 2 }).notNull(),
    name: text('name').notNull(),
    isActiveDestination: boolean('is_active_destination')
      .notNull()
      .default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('countries_iso2_key').on(t.iso2)],
);

export const applicationPortals = pgTable(
  'application_portals',
  {
    id: id(),
    name: text('name').notNull(),
    type: portalType('type').notNull(),
    url: text('url').notNull(),
    instructions: text('instructions'),
    sourceId: sourceId(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('application_portals_name_key').on(t.name),
    index('application_portals_source_id_idx').on(t.sourceId),
  ],
);

export const universities = pgTable(
  'universities',
  {
    id: id(),
    countryId: uuid('country_id')
      .notNull()
      .references(() => countries.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    city: text('city').notNull(),
    websiteUrl: text('website_url'),
    defaultPortalId: uuid('default_portal_id').references(
      () => applicationPortals.id,
      { onDelete: 'restrict' },
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('universities_country_id_name_key').on(t.countryId, t.name),
    index('universities_default_portal_id_idx').on(t.defaultPortalId),
  ],
);

/** Retired, never deleted: students' match history may point at a program. */
export const programs = pgTable(
  'programs',
  {
    id: id(),
    universityId: uuid('university_id')
      .notNull()
      .references(() => universities.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    degreeLevel: degreeLevel('degree_level').notNull(),
    field: text('field').notNull(),
    languagesOfInstruction: instructionLanguage('languages_of_instruction')
      .array()
      .notNull(),
    durationMonths: smallint('duration_months'),
    ects: smallint('ects'),
    /** Integer minor units; 0 = no tuition, null = not stated by the source. */
    tuitionAmountMinor: integer('tuition_amount_minor'),
    tuitionCurrency: char('tuition_currency', { length: 3 }),
    tuitionPeriod: tuitionPeriod('tuition_period'),
    tuitionAppliesTo: text('tuition_applies_to'),
    intakeSeasons: intakeSeason('intake_seasons').array().notNull(),
    portalId: uuid('portal_id').references(() => applicationPortals.id, {
      onDelete: 'restrict',
    }),
    programUrl: text('program_url').notNull(),
    status: programStatus('status').notNull().default('active'),
    sourceId: sourceId(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('programs_university_id_idx').on(t.universityId),
    index('programs_portal_id_idx').on(t.portalId),
    index('programs_source_id_idx').on(t.sourceId),
    index('programs_status_degree_level_idx').on(t.status, t.degreeLevel),
    check(
      'programs_tuition_non_negative',
      sql`${t.tuitionAmountMinor} is null or ${t.tuitionAmountMinor} >= 0`,
    ),
    check(
      'programs_languages_not_empty',
      sql`cardinality(${t.languagesOfInstruction}) > 0`,
    ),
    check(
      'programs_intakes_not_empty',
      sql`cardinality(${t.intakeSeasons}) > 0`,
    ),
  ],
);

/**
 * A requirement as the source states it, optionally with a typed `rule` the matcher runs (T7, D8).
 * Wrong entries are retired (`retired_at`), not deleted.
 */
export const requirements = pgTable(
  'requirements',
  {
    id: id(),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    kind: requirementKind('kind').notNull(),
    description: text('description').notNull(),
    /** Typed check for matching (`requirementRuleSchema`); null = shown as "uncertain". */
    rule: jsonb('rule').$type<RequirementRule>(),
    isMandatory: boolean('is_mandatory').notNull().default(true),
    sourceId: sourceId(),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('requirements_program_id_idx').on(t.programId),
    index('requirements_source_id_idx').on(t.sourceId),
  ],
);

export const languageRequirements = pgTable(
  'language_requirements',
  {
    id: id(),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    test: englishTest('test').notNull(),
    minOverall: numeric('min_overall', {
      precision: 5,
      scale: 1,
      mode: 'number',
    }).notNull(),
    minSubscores:
      jsonb('min_subscores').$type<Partial<Record<SubscoreKey, number>>>(),
    waiverConditions: text('waiver_conditions'),
    sourceId: sourceId(),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('language_requirements_program_id_idx').on(t.programId),
    index('language_requirements_source_id_idx').on(t.sourceId),
    check('language_requirements_min_overall', sql`${t.minOverall} >= 0`),
  ],
);

export const deadlines = pgTable(
  'deadlines',
  {
    id: id(),
    /** Scholarship deadlines add a nullable `scholarship_id` when scholarships land. */
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    kind: deadlineKind('kind').notNull(),
    intakeSeason: intakeSeason('intake_season').notNull(),
    intakeYear: smallint('intake_year').notNull(),
    dueOn: date('due_on').notNull(),
    appliesTo: text('applies_to'),
    /** IANA zone the source states the deadline in. */
    timezone: text('timezone').notNull(),
    sourceId: sourceId(),
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('deadlines_program_id_due_on_idx').on(t.programId, t.dueOn),
    index('deadlines_source_id_idx').on(t.sourceId),
  ],
);

export type CountryRow = typeof countries.$inferSelect;
export type PortalRow = typeof applicationPortals.$inferSelect;
export type UniversityRow = typeof universities.$inferSelect;
export type ProgramRow = typeof programs.$inferSelect;
export type RequirementRow = typeof requirements.$inferSelect;
export type LanguageRequirementRow = typeof languageRequirements.$inferSelect;
export type DeadlineRow = typeof deadlines.$inferSelect;
