import { z } from 'zod';
import { catalogCountrySchema, portalTypeSchema, sourceRefSchema } from './catalog.js';
import { degreeLevelSchema, educationLevelSchema } from './profile.js';

// Roadmap (T8) and the Pakistan attestation rules engine (product rule #3: attestation is data).
// Steps (HEC, IBCC, MOFA, embassy…) and the conditions that trigger them are rows an admin
// maintains with a source. Code never branches on an authority or a board.

export const ATTESTATION_AUTHORITIES = ['university', 'hec', 'ibcc', 'mofa', 'embassy', 'translator', 'notary'] as const;
export const TASK_STATUSES = ['todo', 'in_progress', 'done', 'blocked'] as const;
export const TASK_KINDS = ['profile', 'english_test', 'attestation', 'documents', 'application'] as const;

export const attestationAuthoritySchema = z.enum(ATTESTATION_AUTHORITIES);
export const taskStatusSchema = z.enum(TASK_STATUSES);
export const taskKindSchema = z.enum(TASK_KINDS);
export type AttestationAuthority = z.infer<typeof attestationAuthoritySchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type TaskKind = z.infer<typeof taskKindSchema>;

const text = (max: number, message: string) => z.string().trim().min(1, { message }).max(max);
const httpsUrl = z.url({ protocol: /^https$/, message: 'Enter the full https:// link' }).max(2000);

/**
 * When a step applies. Every condition that is set must hold (AND); a list matches if any of its
 * values does (OR). An empty object applies to everyone.
 */
export const attestationConditionsSchema = z.object({
  /** The student has a completed or in-progress qualification at one of these levels. */
  educationLevels: z.array(educationLevelSchema).min(1).optional(),
  /** One of the student's qualifications was awarded by a body whose name contains one of these (case-insensitive), e.g. "Cambridge". */
  awardingBodyIncludes: z.array(z.string().trim().min(2).max(80)).min(1).optional(),
  targetDegreeLevels: z.array(degreeLevelSchema).min(1).optional(),
  destinationCountries: z.array(catalogCountrySchema).min(1).optional(),
  /** At least one shortlisted program applies through one of these portal types. */
  portalTypes: z.array(portalTypeSchema).min(1).optional(),
});
export type AttestationConditions = z.infer<typeof attestationConditionsSchema>;

export const attestationStepInputSchema = z
  .object({
    authority: attestationAuthoritySchema,
    title: text(200, 'Enter a short title'),
    why: text(1000, 'Explain why this step is needed'),
    requiredDocuments: z.array(z.string().trim().min(1).max(200)).max(20),
    officialUrl: httpsUrl.nullable().optional(),
    /** Estimates only — shown as such, never as a promise. */
    processingDaysMin: z.number().int().min(0).max(365).nullable().optional(),
    processingDaysMax: z.number().int().min(0).max(365).nullable().optional(),
    /** Plain-language fee note from the source; shown with "verify the current fee". */
    feeNote: z.string().trim().max(500).nullable().optional(),
    sourceId: z.uuid({ message: 'Choose the source for this step' }),
  })
  .refine((s) => s.processingDaysMin == null || s.processingDaysMax == null || s.processingDaysMin <= s.processingDaysMax, {
    path: ['processingDaysMax'],
    message: 'Must be at least the minimum',
  });
export type AttestationStepInput = z.infer<typeof attestationStepInputSchema>;

export const attestationStepSchema = z.object({
  id: z.uuid(),
  authority: attestationAuthoritySchema,
  title: z.string(),
  why: z.string(),
  requiredDocuments: z.array(z.string()),
  officialUrl: z.string().nullable(),
  processingDaysMin: z.number().int().nullable(),
  processingDaysMax: z.number().int().nullable(),
  feeNote: z.string().nullable(),
  source: sourceRefSchema,
});
export type AttestationStep = z.infer<typeof attestationStepSchema>;

export const attestationRuleInputSchema = z.object({
  stepId: z.uuid({ message: 'Choose the step' }),
  conditions: attestationConditionsSchema,
  /** Order in the checklist (lower first). */
  sequence: z.number().int().min(0).max(1000),
  dependsOnStepIds: z.array(z.uuid()).max(10),
  activeFrom: z.iso.date().nullable().optional(),
  /** Set to retire a rule when a process changes; the new process is a new rule. */
  activeTo: z.iso.date().nullable().optional(),
});
export type AttestationRuleInput = z.infer<typeof attestationRuleInputSchema>;

export const attestationRuleSchema = z.object({
  id: z.uuid(),
  stepId: z.uuid(),
  conditions: attestationConditionsSchema,
  sequence: z.number().int(),
  dependsOnStepIds: z.array(z.uuid()),
  activeFrom: z.iso.date().nullable(),
  activeTo: z.iso.date().nullable(),
});
export type AttestationRule = z.infer<typeof attestationRuleSchema>;

/** One step of a student's checklist, in order, with what it waits for. */
export const checklistStepSchema = attestationStepSchema.extend({
  order: z.number().int(),
  dependsOnStepIds: z.array(z.uuid()),
});
export type ChecklistStep = z.infer<typeof checklistStepSchema>;

// ─── Roadmap & tasks ────────────────────────────────────────────────────────────

export const roadmapTaskSchema = z.object({
  id: z.uuid(),
  /** Stable key so regenerating keeps the student's progress, e.g. "attestation:<stepId>". */
  key: z.string(),
  kind: taskKindSchema,
  title: z.string(),
  why: z.string(),
  weekIndex: z.number().int(),
  dueOn: z.iso.date().nullable(),
  status: taskStatusSchema,
  programId: z.uuid().nullable(),
  /** The fact the task is based on (a deadline or an attestation step), if any. */
  source: sourceRefSchema.nullable(),
  dependsOnKeys: z.array(z.string()),
  /** The due date falls after the deadline it serves: start now or check the timeline. */
  atRisk: z.boolean(),
  /**
   * The verified facts, the shortlist or the profile changed after the plan was built, so this
   * task's text or date is no longer what Wayfare would plan today. Shown as outdated, never
   * rewritten silently (product rule 2).
   */
  changedSincePlan: z.boolean(),
});
export type RoadmapTask = z.infer<typeof roadmapTaskSchema>;

export const roadmapSchema = z.object({
  id: z.uuid(),
  generatedAt: z.iso.datetime({ offset: true }),
  /** The earliest application deadline among shortlisted programs; the plan works back from it. */
  anchorDeadline: z.iso.date().nullable(),
  tasks: z.array(roadmapTaskSchema),
  checklist: z.array(checklistStepSchema),
  /** A task changed, or a task is missing, compared with a plan built from today's facts. */
  isOutdated: z.boolean(),
});
export type Roadmap = z.infer<typeof roadmapSchema>;

export const ROADMAP_OUTDATED_NOTICE =
  'Something changed after you built this plan. Rebuild it to get the current dates and steps.';
export const TASK_CHANGED_NOTICE =
  'This changed after you built your plan — rebuild your roadmap before you rely on it.';

export const roadmapResponseSchema = z.object({
  roadmap: roadmapSchema.nullable(),
  /** Generating a roadmap is part of the one-time assessment (T10). */
  hasAssessment: z.boolean(),
});
export type RoadmapResponse = z.infer<typeof roadmapResponseSchema>;

export const updateTaskInputSchema = z.object({ status: taskStatusSchema });
export type UpdateTaskInput = z.infer<typeof updateTaskInputSchema>;

export const ROADMAP_DISCLAIMER =
  'Processing times are estimates from official sources, not promises. Check every step and fee on the linked page before you act.';
