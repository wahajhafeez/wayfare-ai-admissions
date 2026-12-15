import {
  ATTESTATION_AUTHORITIES,
  TASK_KINDS,
  TASK_STATUSES,
  type AttestationConditions,
} from '@wayfare/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { programs } from './catalog.js';
import { createdAt, id, updatedAt } from './columns.js';
import { profiles } from './profile.js';
import { sources } from './verification.js';

export const attestationAuthority = pgEnum(
  'attestation_authority',
  ATTESTATION_AUTHORITIES,
);
export const taskStatus = pgEnum('task_status', TASK_STATUSES);
export const taskKind = pgEnum('task_kind', TASK_KINDS);

/** One attestation/legalisation step (product rule #3: data, not code). Fact-bearing. */
export const attestationSteps = pgTable(
  'attestation_steps',
  {
    id: id(),
    authority: attestationAuthority('authority').notNull(),
    title: text('title').notNull(),
    why: text('why').notNull(),
    requiredDocuments: jsonb('required_documents')
      .$type<string[]>()
      .notNull()
      .default([]),
    officialUrl: text('official_url'),
    processingDaysMin: smallint('processing_days_min'),
    processingDaysMax: smallint('processing_days_max'),
    feeNote: text('fee_note'),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('attestation_steps_source_id_idx').on(t.sourceId)],
);

/** When a step applies to a student, and in what order. Retired with `active_to`, never deleted. */
export const attestationRules = pgTable(
  'attestation_rules',
  {
    id: id(),
    stepId: uuid('step_id')
      .notNull()
      .references(() => attestationSteps.id, { onDelete: 'restrict' }),
    conditions: jsonb('conditions').$type<AttestationConditions>().notNull(),
    sequence: smallint('sequence').notNull(),
    dependsOnStepIds: uuid('depends_on_step_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    activeFrom: date('active_from'),
    activeTo: date('active_to'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('attestation_rules_step_id_idx').on(t.stepId)],
);

/** A student's current plan (one per profile, regenerated in place). */
export const roadmaps = pgTable(
  'roadmaps',
  {
    id: id(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    anchorDeadline: date('anchor_deadline'),
    generatedAt: timestamp('generated_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('roadmaps_profile_id_key').on(t.profileId)],
);

export const roadmapTasks = pgTable(
  'roadmap_tasks',
  {
    id: id(),
    roadmapId: uuid('roadmap_id')
      .notNull()
      .references(() => roadmaps.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    kind: taskKind('kind').notNull(),
    title: text('title').notNull(),
    why: text('why').notNull(),
    weekIndex: smallint('week_index').notNull(),
    dueOn: date('due_on'),
    status: taskStatus('status').notNull().default('todo'),
    programId: uuid('program_id').references(() => programs.id, {
      onDelete: 'restrict',
    }),
    /** Required when the task cites a fact (a deadline or an attestation step). */
    sourceId: uuid('source_id').references(() => sources.id, {
      onDelete: 'restrict',
    }),
    dependsOnKeys: text('depends_on_keys')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    atRisk: boolean('at_risk').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('roadmap_tasks_roadmap_key_key').on(t.roadmapId, t.key),
    index('roadmap_tasks_program_id_idx').on(t.programId),
    index('roadmap_tasks_source_id_idx').on(t.sourceId),
    check('roadmap_tasks_week_positive', sql`${t.weekIndex} >= 1`),
  ],
);

export type AttestationStepRow = typeof attestationSteps.$inferSelect;
export type AttestationRuleRow = typeof attestationRules.$inferSelect;
export type RoadmapRow = typeof roadmaps.$inferSelect;
export type RoadmapTaskRow = typeof roadmapTasks.$inferSelect;
