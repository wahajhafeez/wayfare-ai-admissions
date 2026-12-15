import { z } from 'zod';
import { sourceRefSchema, sourceSchema } from './catalog.js';

// Verification domain (T6): the append-only change history of every fact and source, and
// conflicts between sources. Conflicts are flagged and resolved by an admin with a note —
// the product never picks one source's value on its own (product rule #2).

/** Every kind of record a verification log or conflict can point at. */
export const FACT_ENTITY_TYPES = [
  'source',
  'application_portal',
  'program',
  'requirement',
  'language_requirement',
  'deadline',
  'attestation_step',
] as const;
/** Conflicts are between facts, never about a source row itself. */
export const CONFLICT_ENTITY_TYPES = [
  'application_portal',
  'program',
  'requirement',
  'language_requirement',
  'deadline',
] as const;

export const VERIFICATION_ACTIONS = [
  'created',
  'updated',
  'retired',
  'verified',
  'baseline_recorded',
  'change_detected',
  'check_failed',
  'unreachable',
  'conflict_flagged',
  'conflict_resolved',
] as const;
export const VERIFICATION_ACTOR_TYPES = ['user', 'job'] as const;
export const CONFLICT_STATUSES = ['open', 'resolved'] as const;

/** Consecutive failed automatic checks before a source is marked unreachable. */
export const MAX_CHECK_FAILURES = 3;
/** The scanner re-checks sources due within this many days. */
export const REVERIFY_LOOKAHEAD_DAYS = 2;

export const factEntityTypeSchema = z.enum(FACT_ENTITY_TYPES);
export const conflictEntityTypeSchema = z.enum(CONFLICT_ENTITY_TYPES);
export const verificationActionSchema = z.enum(VERIFICATION_ACTIONS);
export const conflictStatusSchema = z.enum(CONFLICT_STATUSES);
export type FactEntityType = z.infer<typeof factEntityTypeSchema>;
export type ConflictEntityType = z.infer<typeof conflictEntityTypeSchema>;
export type VerificationAction = z.infer<typeof verificationActionSchema>;
export type ConflictStatus = z.infer<typeof conflictStatusSchema>;

const todayUtc = () => new Date().toISOString().slice(0, 10);
const note = (max: number, message: string) => z.string().trim().min(1, { message }).max(max);

// ─── Verification log ───────────────────────────────────────────────────────────

export const verificationLogSchema = z.object({
  id: z.uuid(),
  sourceId: z.uuid().nullable(),
  entityType: factEntityTypeSchema,
  entityId: z.uuid(),
  action: verificationActionSchema,
  previousValue: z.unknown().nullable(),
  newValue: z.unknown().nullable(),
  actorType: z.enum(VERIFICATION_ACTOR_TYPES),
  actorUserId: z.uuid().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type VerificationLog = z.infer<typeof verificationLogSchema>;

// ─── Admin re-verification ──────────────────────────────────────────────────────

/** An admin re-checked the page by hand today and it still supports the facts that cite it. */
export const verifySourceInputSchema = z
  .object({
    nextVerificationDue: z.iso.date({ message: 'Enter a valid date' }),
    note: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((v) => v.nextVerificationDue > todayUtc(), {
    path: ['nextVerificationDue'],
    message: 'Must be after today',
  });
export type VerifySourceInput = z.infer<typeof verifySourceInputSchema>;

// ─── Conflicts ──────────────────────────────────────────────────────────────────

export const conflictInputSchema = z
  .object({
    entityType: conflictEntityTypeSchema,
    entityId: z.uuid(),
    /** What disagrees, e.g. "Application deadline" or "Minimum IELTS overall". */
    field: note(120, 'Say what the sources disagree on'),
    sourceAId: z.uuid({ message: 'Choose the first source' }),
    valueA: note(500, 'Enter what the first source says'),
    sourceBId: z.uuid({ message: 'Choose the other source' }),
    valueB: note(500, 'Enter what the other source says'),
    note: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((c) => c.sourceAId !== c.sourceBId, {
    path: ['sourceBId'],
    message: 'A conflict needs two different sources',
  });
export type ConflictInput = z.infer<typeof conflictInputSchema>;

export const resolveConflictInputSchema = z.object({
  /** What the admin checked and decided. Required: resolutions are never silent. */
  resolutionNote: note(1000, 'Explain how you resolved it'),
});
export type ResolveConflictInput = z.infer<typeof resolveConflictInputSchema>;

export const conflictSchema = z.object({
  id: z.uuid(),
  entityType: conflictEntityTypeSchema,
  entityId: z.uuid(),
  /** The program the fact belongs to (null for portals), for navigation. */
  programId: z.uuid().nullable(),
  field: z.string(),
  sourceA: sourceRefSchema,
  valueA: z.string(),
  sourceB: sourceRefSchema,
  valueB: z.string(),
  status: conflictStatusSchema,
  note: z.string().nullable(),
  flaggedAt: z.iso.datetime({ offset: true }),
  resolvedAt: z.iso.datetime({ offset: true }).nullable(),
  resolutionNote: z.string().nullable(),
});
export type Conflict = z.infer<typeof conflictSchema>;

/** The exact wording the product uses wherever a conflict is shown. */
export const CONFLICT_MESSAGE = 'Conflicting information found — flagged for verification';

/** What needs an admin: changed, unreachable or overdue sources, and open conflicts. */
export const verificationQueueSchema = z.object({
  changed: z.array(sourceSchema),
  unreachable: z.array(sourceSchema),
  due: z.array(sourceSchema),
  conflicts: z.array(conflictSchema),
});
export type VerificationQueue = z.infer<typeof verificationQueueSchema>;
