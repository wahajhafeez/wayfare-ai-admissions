import { z } from 'zod';
import { confidenceSchema } from './confidence.js';
import {
  degreeLevelSchema,
  englishTestSchema,
  intakeSeasonSchema,
  SUBSCORE_KEYS,
  scoreBandFor,
} from './profile.js';

// Catalog (T5): countries, application portals, universities, programs and the facts attached to
// programs (requirements, language requirements, deadlines). Every fact-bearing record cites a
// Source (product rule #2). Input schemas never transform values into a different shape, so what
// a client validates is exactly what the API accepts.

// ─── Enums ──────────────────────────────────────────────────────────────────────

/** Source priority, highest first (PDF §13). The index is the priority (0 = highest). */
export const SOURCE_TYPES = [
  'official_university',
  'official_government',
  'official_portal',
  'official_scholarship',
  'embassy',
  'institutional',
  'secondary',
] as const;
export const SOURCE_STATUSES = ['active', 'change_detected', 'unreachable', 'retired'] as const;

/** MVP destinations (decision D7: Germany + Netherlands). More countries are new rows, not code. */
export const CATALOG_COUNTRIES = ['DE', 'NL'] as const;
export const PORTAL_TYPES = ['uni_assist', 'studielink', 'campus_france', 'direct'] as const;
export const PROGRAM_STATUSES = ['active', 'needs_reverification', 'retired'] as const;
export const INSTRUCTION_LANGUAGES = ['en', 'de', 'nl'] as const;
export const TUITION_PERIODS = ['semester', 'year', 'total'] as const;
export const REQUIREMENT_KINDS = [
  'degree_level',
  'min_grade',
  'subject_background',
  'credits',
  'document',
  'aps',
  'other',
] as const;
export const DEADLINE_KINDS = ['application', 'documents', 'aps', 'scholarship'] as const;

export const sourceTypeSchema = z.enum(SOURCE_TYPES);
export const sourceStatusSchema = z.enum(SOURCE_STATUSES);
export const catalogCountrySchema = z.enum(CATALOG_COUNTRIES);
export const portalTypeSchema = z.enum(PORTAL_TYPES);
export const programStatusSchema = z.enum(PROGRAM_STATUSES);
export const instructionLanguageSchema = z.enum(INSTRUCTION_LANGUAGES);
export const tuitionPeriodSchema = z.enum(TUITION_PERIODS);
export const requirementKindSchema = z.enum(REQUIREMENT_KINDS);
export const deadlineKindSchema = z.enum(DEADLINE_KINDS);

export type SourceType = z.infer<typeof sourceTypeSchema>;
export type SourceStatus = z.infer<typeof sourceStatusSchema>;
export type CatalogCountry = z.infer<typeof catalogCountrySchema>;
export type PortalType = z.infer<typeof portalTypeSchema>;
export type ProgramStatus = z.infer<typeof programStatusSchema>;
export type RequirementKind = z.infer<typeof requirementKindSchema>;
export type DeadlineKind = z.infer<typeof deadlineKindSchema>;

/** Default re-verification window an admin starts from. Per-fact-kind intervals arrive with T6. */
export const DEFAULT_REVERIFY_DAYS = 30;
export const CATALOG_PAGE_MAX = 100;

// ─── Shared field schemas ───────────────────────────────────────────────────────

const isoDate = z.iso.date({ message: 'Enter a valid date' });
const httpsUrl = z
  .url({ protocol: /^https$/, message: 'Enter the full https:// link' })
  .max(2000);
const name = (max: number, message: string) => z.string().trim().min(1, { message }).max(max);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const todayUtc = () => new Date().toISOString().slice(0, 10);

export const pageQuerySchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(CATALOG_PAGE_MAX).default(50),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), nextCursor: z.uuid().nullable() });

// ─── Sources ────────────────────────────────────────────────────────────────────

export const sourceInputSchema = z
  .object({
    url: httpsUrl,
    type: sourceTypeSchema,
    publisher: name(200, 'Enter who publishes this page'),
    title: name(300, 'Enter the page title'),
    confidence: confidenceSchema,
    /** The day an admin checked the page. */
    lastVerifiedOn: isoDate,
    nextVerificationDue: isoDate,
    /** The date the page says the information takes effect, if it says one. */
    effectiveDate: isoDate.nullable().optional(),
    status: sourceStatusSchema.optional(),
  })
  .superRefine((s, ctx) => {
    if (s.lastVerifiedOn > todayUtc()) {
      ctx.addIssue({ code: 'custom', path: ['lastVerifiedOn'], message: 'Can’t be in the future' });
    }
    if (s.nextVerificationDue <= s.lastVerifiedOn) {
      ctx.addIssue({
        code: 'custom',
        path: ['nextVerificationDue'],
        message: 'Must be after the day it was verified',
      });
    }
  });
export type SourceInput = z.infer<typeof sourceInputSchema>;

export const sourceSchema = z.object({
  id: z.uuid(),
  url: z.string(),
  type: sourceTypeSchema,
  publisher: z.string(),
  title: z.string(),
  confidence: confidenceSchema,
  status: sourceStatusSchema,
  lastVerifiedAt: z.iso.datetime({ offset: true }),
  nextVerificationDue: z.iso.datetime({ offset: true }),
  effectiveDate: z.iso.date().nullable(),
  /** Past its re-verification date, or flagged by re-verification. Shown as stale, never as current. */
  isStale: z.boolean(),
  /** Open conflict with another source. Conflict tracking arrives with T6; until then always false. */
  hasConflict: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Source = z.infer<typeof sourceSchema>;

/** Compact source attached to every fact-bearing record in API responses (API standards §fact-bearing). */
export const sourceRefSchema = sourceSchema.pick({
  id: true,
  url: true,
  title: true,
  type: true,
  confidence: true,
  status: true,
  lastVerifiedAt: true,
  nextVerificationDue: true,
  isStale: true,
  hasConflict: true,
});
export type SourceRef = z.infer<typeof sourceRefSchema>;

/** Pure: whether a source must be shown as stale at `now`. */
export const isSourceStale = (
  s: { nextVerificationDue: Date | string; status: SourceStatus },
  now: Date = new Date(),
): boolean => s.status !== 'active' || new Date(s.nextVerificationDue).getTime() < now.getTime();

export const sourceListQuerySchema = pageQuerySchema.extend({
  status: sourceStatusSchema.optional(),
  stale: z.enum(['true', 'false']).optional(),
});

// ─── Countries ──────────────────────────────────────────────────────────────────

export const countrySchema = z.object({
  id: z.uuid(),
  code: catalogCountrySchema,
  name: z.string(),
  isActiveDestination: z.boolean(),
});
export type Country = z.infer<typeof countrySchema>;

// ─── Application portals ────────────────────────────────────────────────────────

export const portalInputSchema = z.object({
  name: name(120, 'Enter the portal name'),
  type: portalTypeSchema,
  url: httpsUrl,
  instructions: optionalText(4000),
  sourceId: z.uuid({ message: 'Choose the source for this portal' }),
});
export type PortalInput = z.infer<typeof portalInputSchema>;

export const portalSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: portalTypeSchema,
  url: z.string(),
  instructions: z.string().nullable(),
  source: sourceRefSchema,
});
export type Portal = z.infer<typeof portalSchema>;

// ─── Universities ───────────────────────────────────────────────────────────────

export const universityInputSchema = z.object({
  countryCode: catalogCountrySchema,
  name: name(200, 'Enter the university name'),
  city: name(120, 'Enter the city'),
  websiteUrl: httpsUrl.nullable().optional(),
  defaultPortalId: z.uuid().nullable().optional(),
});
export type UniversityInput = z.infer<typeof universityInputSchema>;

export const universitySchema = z.object({
  id: z.uuid(),
  country: countrySchema.pick({ code: true, name: true }),
  name: z.string(),
  city: z.string(),
  websiteUrl: z.string().nullable(),
  defaultPortal: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  programCount: z.number().int(),
});
export type University = z.infer<typeof universitySchema>;

export const universityListQuerySchema = pageQuerySchema.extend({
  country: catalogCountrySchema.optional(),
});

// ─── Programs ───────────────────────────────────────────────────────────────────

const programFields = {
  universityId: z.uuid({ message: 'Choose the university' }),
  name: name(300, 'Enter the program name'),
  degreeLevel: degreeLevelSchema,
  field: name(120, 'Enter the subject area'),
  languagesOfInstruction: z
    .array(instructionLanguageSchema)
    .min(1, { message: 'Choose at least one language' })
    .refine((l) => new Set(l).size === l.length, { message: 'Languages must be unique' }),
  durationMonths: z.number({ error: 'Enter a number' }).int().min(1).max(120).nullable().optional(),
  ects: z.number({ error: 'Enter a number' }).int().min(1).max(600).nullable().optional(),
  /** Integer minor units (cents). 0 = no tuition; null = not stated on the source. */
  tuitionAmountMinor: z
    .number({ error: 'Enter a number' })
    .int({ message: 'Enter whole cents' })
    .min(0)
    .max(100_000_000)
    .nullable()
    .optional(),
  tuitionCurrency: z
    .string()
    .regex(/^[A-Z]{3}$/, { message: 'Use a 3-letter currency code, e.g. EUR' })
    .nullable()
    .optional(),
  tuitionPeriod: tuitionPeriodSchema.nullable().optional(),
  /** Who the tuition applies to, as the source says it, e.g. "non-EU students". */
  tuitionAppliesTo: optionalText(200),
  intakeSeasons: z
    .array(intakeSeasonSchema)
    .min(1, { message: 'Choose at least one intake' })
    .refine((l) => new Set(l).size === l.length, { message: 'Intakes must be unique' }),
  portalId: z.uuid().nullable().optional(),
  programUrl: httpsUrl,
  sourceId: z.uuid({ message: 'Choose the source for this program' }),
};

const tuitionConsistent = (
  p: {
    tuitionAmountMinor?: number | null | undefined;
    tuitionCurrency?: string | null | undefined;
    tuitionPeriod?: string | null | undefined;
  },
  ctx: z.RefinementCtx,
) => {
  const charged = (p.tuitionAmountMinor ?? 0) > 0;
  if (charged && !p.tuitionCurrency) {
    ctx.addIssue({ code: 'custom', path: ['tuitionCurrency'], message: 'Enter the currency' });
  }
  if (charged && !p.tuitionPeriod) {
    ctx.addIssue({ code: 'custom', path: ['tuitionPeriod'], message: 'Choose per semester, per year or total' });
  }
};

export const programInputSchema = z.object(programFields).superRefine(tuitionConsistent);
export type ProgramInput = z.infer<typeof programInputSchema>;

export const programUpdateSchema = z
  .object({ ...programFields, status: programStatusSchema })
  .superRefine(tuitionConsistent);
export type ProgramUpdate = z.infer<typeof programUpdateSchema>;

/** Admin re-checked every fact of a program flagged "needs re-verification" and sets it active again. */
export const reactivateProgramInputSchema = z.object({
  note: z.string().trim().min(3, { message: 'Say what you checked' }).max(1000),
});
export type ReactivateProgramInput = z.infer<typeof reactivateProgramInputSchema>;

export const programSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  degreeLevel: degreeLevelSchema,
  field: z.string(),
  status: programStatusSchema,
  university: z.object({ id: z.uuid(), name: z.string(), city: z.string(), countryCode: catalogCountrySchema }),
  source: sourceRefSchema,
  updatedAt: z.iso.datetime({ offset: true }),
});
export type ProgramSummary = z.infer<typeof programSummarySchema>;

export const programListQuerySchema = pageQuerySchema.extend({
  country: catalogCountrySchema.optional(),
  universityId: z.uuid().optional(),
  status: programStatusSchema.optional(),
});

// ─── Program facts ──────────────────────────────────────────────────────────────

/**
 * A requirement turned into a check the matcher can run (T7, decision D8: deterministic rules).
 * An admin writes it from the source's wording. Grades are compared only on the same scheme and
 * scale — never converted — so anything else is "uncertain".
 */
export const RULE_TYPES = ['degree_level', 'subject', 'min_grade', 'min_duration'] as const;
export const requirementRuleSchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('degree_level'), minLevel: z.enum(['bachelor', 'master']) }),
    z.object({
      type: z.literal('subject'),
      /** Subjects the source accepts, e.g. ["Computer Science", "Software Engineering"]. */
      acceptedFields: z.array(z.string().trim().min(2).max(80)).min(1, { message: 'Add at least one subject' }).max(20),
    }),
    z.object({
      type: z.literal('min_grade'),
      scheme: z.enum(['cgpa', 'percentage']),
      minValue: z.number({ error: 'Enter a number' }).positive(),
      /** Required for CGPA (e.g. 4), ignored for percentage. */
      scale: z.number({ error: 'Enter a number' }).positive().max(10).nullable(),
    }),
    z.object({ type: z.literal('min_duration'), minYears: z.number({ error: 'Enter a number' }).int().min(1).max(6) }),
  ])
  .superRefine((r, ctx) => {
    if (r.type !== 'min_grade') return;
    if (r.scheme === 'cgpa' && r.scale === null) {
      ctx.addIssue({ code: 'custom', path: ['scale'], message: 'Enter the CGPA scale, e.g. 4' });
    }
    if (r.scheme === 'cgpa' && r.scale !== null && r.minValue > r.scale) {
      ctx.addIssue({ code: 'custom', path: ['minValue'], message: 'Can’t be above the scale' });
    }
    if (r.scheme === 'percentage' && r.minValue > 100) {
      ctx.addIssue({ code: 'custom', path: ['minValue'], message: 'A percentage can’t be above 100' });
    }
  });
export type RequirementRule = z.infer<typeof requirementRuleSchema>;

export const requirementInputSchema = z.object({
  kind: requirementKindSchema,
  /** As the source states it. */
  description: name(2000, 'Describe the requirement as the source states it'),
  isMandatory: z.boolean(),
  /** Optional check for matching; without one the requirement is shown as "uncertain". */
  rule: requirementRuleSchema.nullable().optional(),
  sourceId: z.uuid({ message: 'Choose the source for this requirement' }),
});
export type RequirementInput = z.infer<typeof requirementInputSchema>;

export const requirementSchema = z.object({
  id: z.uuid(),
  kind: requirementKindSchema,
  description: z.string(),
  isMandatory: z.boolean(),
  rule: requirementRuleSchema.nullable(),
  source: sourceRefSchema,
});
export type Requirement = z.infer<typeof requirementSchema>;

const minSubscoresSchema = z.object(
  Object.fromEntries(SUBSCORE_KEYS.map((k) => [k, z.number({ error: 'Enter a number' }).optional()])) as Record<
    (typeof SUBSCORE_KEYS)[number],
    z.ZodOptional<z.ZodNumber>
  >,
);

export const languageRequirementInputSchema = z
  .object({
    test: englishTestSchema,
    minOverall: z.number({ error: 'Enter a number' }),
    minSubscores: minSubscoresSchema.nullable().optional(),
    /** When the program waives the test, as the source states it (e.g. English-taught bachelor's). */
    waiverConditions: optionalText(2000),
    sourceId: z.uuid({ message: 'Choose the source for this requirement' }),
  })
  .superRefine((r, ctx) => {
    // For TOEFL iBT the number decides the scale (1–6 from 21 Jan 2026, 0–120 before); the admin
    // enters the requirement as the official page states it, on either scale.
    const rules = scoreBandFor(r.test, r.minOverall);
    if (r.minOverall < rules.min || r.minOverall > rules.max) {
      ctx.addIssue({
        code: 'custom',
        path: ['minOverall'],
        message: `Must be between ${rules.min} and ${rules.max}`,
      });
    }
    for (const key of SUBSCORE_KEYS) {
      const v = r.minSubscores?.[key];
      if (v === undefined) continue;
      if (!rules.sub || v < rules.sub.min || v > rules.sub.max) {
        ctx.addIssue({
          code: 'custom',
          path: ['minSubscores', key],
          message: rules.sub ? `Must be between ${rules.sub.min} and ${rules.sub.max}` : 'This test has no section scores',
        });
      }
    }
  });
export type LanguageRequirementInput = z.infer<typeof languageRequirementInputSchema>;

export const languageRequirementSchema = z.object({
  id: z.uuid(),
  test: englishTestSchema,
  minOverall: z.number(),
  minSubscores: minSubscoresSchema.nullable(),
  waiverConditions: z.string().nullable(),
  source: sourceRefSchema,
});
export type LanguageRequirement = z.infer<typeof languageRequirementSchema>;

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const deadlineInputSchema = z.object({
  kind: deadlineKindSchema,
  intakeSeason: intakeSeasonSchema,
  intakeYear: z.number({ error: 'Enter a year' }).int().min(2020).max(2040),
  dueOn: isoDate,
  /** Who the deadline applies to, as the source says it, e.g. "non-EU applicants". */
  appliesTo: optionalText(200),
  /** The time zone the source states the deadline in (IANA, e.g. Europe/Berlin). */
  timezone: z.string().refine(isTimeZone, { message: 'Use a time zone like Europe/Berlin' }),
  sourceId: z.uuid({ message: 'Choose the source for this deadline' }),
});
export type DeadlineInput = z.infer<typeof deadlineInputSchema>;

export const deadlineSchema = z.object({
  id: z.uuid(),
  kind: deadlineKindSchema,
  intakeSeason: intakeSeasonSchema,
  intakeYear: z.number().int(),
  dueOn: z.iso.date(),
  appliesTo: z.string().nullable(),
  timezone: z.string(),
  source: sourceRefSchema,
});
export type Deadline = z.infer<typeof deadlineSchema>;

export const programDetailSchema = programSummarySchema.extend({
  languagesOfInstruction: z.array(instructionLanguageSchema),
  durationMonths: z.number().int().nullable(),
  ects: z.number().int().nullable(),
  tuitionAmountMinor: z.number().int().nullable(),
  tuitionCurrency: z.string().nullable(),
  tuitionPeriod: tuitionPeriodSchema.nullable(),
  tuitionAppliesTo: z.string().nullable(),
  intakeSeasons: z.array(intakeSeasonSchema),
  portal: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  programUrl: z.string(),
  requirements: z.array(requirementSchema),
  languageRequirements: z.array(languageRequirementSchema),
  deadlines: z.array(deadlineSchema),
});
export type ProgramDetail = z.infer<typeof programDetailSchema>;
