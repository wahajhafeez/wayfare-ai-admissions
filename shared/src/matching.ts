import { z } from 'zod';
import {
  deadlineSchema,
  programDetailSchema,
  programSummarySchema,
  sourceRefSchema,
} from './catalog.js';
import { matchVerdictSchema } from './match-verdict.js';

// Matching (T7). Deterministic: every check says meets / doesn't meet / uncertain and why.
// No score, no percentage, no "chance" anywhere (product rule #1).

export const MATCH_BUCKETS = ['highly_compatible', 'potentially_compatible', 'not_yet_compatible'] as const;
export const matchBucketSchema = z.enum(MATCH_BUCKETS);
export type MatchBucket = z.infer<typeof matchBucketSchema>;

export const matchItemSchema = z.object({
  /** Requirement id, or "english" for the English requirement. */
  key: z.string(),
  label: z.string(),
  verdict: matchVerdictSchema,
  reason: z.string(),
  isMandatory: z.boolean(),
  source: sourceRefSchema,
});
export type MatchItem = z.infer<typeof matchItemSchema>;

export const verdictCountsSchema = z.object({
  meets: z.number().int(),
  does_not_meet: z.number().int(),
  uncertain: z.number().int(),
});

export const programMatchSchema = z.object({
  program: programSummarySchema,
  bucket: matchBucketSchema,
  counts: verdictCountsSchema,
  /** Next application deadline for the student's target intake, if the catalog has one. */
  nextDeadline: deadlineSchema.nullable(),
  /**
   * Other upcoming application deadlines for the same intake (a program can list one per applicant
   * group). Wayfare shows the earliest as `nextDeadline` and never picks one silently.
   */
  otherDeadlines: z.array(deadlineSchema),
  /** Every application deadline for the target intake has passed. */
  deadlinesPassed: z.boolean(),
  shortlisted: z.boolean(),
});
export type ProgramMatch = z.infer<typeof programMatchSchema>;

export const matchesResponseSchema = z.object({
  /** False until plans and a qualification are saved; `missing` says what to add. */
  profileReady: z.boolean(),
  missing: z.array(z.string()),
  matches: z.array(programMatchSchema),
});
export type MatchesResponse = z.infer<typeof matchesResponseSchema>;

export const matchDetailSchema = programMatchSchema.extend({
  detail: programDetailSchema,
  items: z.array(matchItemSchema),
});
export type MatchDetail = z.infer<typeof matchDetailSchema>;

/** Shown wherever matches appear. */
/** Shown on a program whose source page changed and whose facts an admin has not re-checked yet. */
export const PROGRAM_RECHECK_NOTICE =
  'A source for this program changed and Wayfare is re-checking its facts. Treat everything below as unconfirmed until that is done.';

export const SEVERAL_DEADLINES_NOTICE =
  'This program lists more than one application deadline for your intake. The earliest is shown — check on the source which one applies to you.';

export const MATCH_DISCLAIMER =
  'Wayfare checks your profile against requirements it has verified from official sources. It does not predict or guarantee admission — the university decides.';
