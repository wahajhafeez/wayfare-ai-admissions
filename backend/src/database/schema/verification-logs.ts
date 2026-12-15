import {
  CONFLICT_STATUSES,
  FACT_ENTITY_TYPES,
  VERIFICATION_ACTIONS,
  VERIFICATION_ACTOR_TYPES,
} from '@wayfare/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { programs } from './catalog.js';
import { createdAt, id, updatedAt } from './columns.js';
import { sources } from './verification.js';

export const factEntityType = pgEnum('fact_entity_type', FACT_ENTITY_TYPES);
export const verificationAction = pgEnum(
  'verification_action',
  VERIFICATION_ACTIONS,
);
export const verificationActorType = pgEnum(
  'verification_actor_type',
  VERIFICATION_ACTOR_TYPES,
);
export const conflictStatus = pgEnum('conflict_status', CONFLICT_STATUSES);

/**
 * Change history of every source and fact (T6). Append-only: a trigger in the migration rejects
 * UPDATE and DELETE. No updated_at by design.
 */
export const verificationLogs = pgTable(
  'verification_logs',
  {
    id: id(),
    sourceId: uuid('source_id').references(() => sources.id, {
      onDelete: 'restrict',
    }),
    entityType: factEntityType('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    action: verificationAction('action').notNull(),
    previousValue: jsonb('previous_value'),
    newValue: jsonb('new_value'),
    actorType: verificationActorType('actor_type').notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [
    index('verification_logs_entity_idx').on(
      t.entityType,
      t.entityId,
      t.createdAt,
    ),
    index('verification_logs_source_id_created_at_idx').on(
      t.sourceId,
      t.createdAt,
    ),
    index('verification_logs_actor_user_id_idx').on(t.actorUserId),
  ],
);

/**
 * Two sources disagree about one field of a fact. Flagged and resolved only by a platform_admin
 * with a note; nothing ever picks a value automatically (product rule #2).
 */
export const factConflicts = pgTable(
  'fact_conflicts',
  {
    id: id(),
    entityType: factEntityType('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    /** The program the fact belongs to, for navigation; null for portals. */
    programId: uuid('program_id').references(() => programs.id, {
      onDelete: 'restrict',
    }),
    field: text('field').notNull(),
    sourceAId: uuid('source_a_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'restrict' }),
    valueA: text('value_a').notNull(),
    sourceBId: uuid('source_b_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'restrict' }),
    valueB: text('value_b').notNull(),
    status: conflictStatus('status').notNull().default('open'),
    note: text('note'),
    flaggedByUserId: uuid('flagged_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    resolutionNote: text('resolution_note'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('fact_conflicts_open_entity_idx')
      .on(t.entityType, t.entityId)
      .where(sql`${t.status} = 'open'`),
    index('fact_conflicts_program_id_idx').on(t.programId),
    index('fact_conflicts_source_a_id_idx').on(t.sourceAId),
    index('fact_conflicts_source_b_id_idx').on(t.sourceBId),
    index('fact_conflicts_flagged_by_user_id_idx').on(t.flaggedByUserId),
    index('fact_conflicts_resolved_by_user_id_idx').on(t.resolvedByUserId),
    check('fact_conflicts_not_a_source', sql`${t.entityType} <> 'source'`),
    check('fact_conflicts_two_sources', sql`${t.sourceAId} <> ${t.sourceBId}`),
    check(
      'fact_conflicts_resolution_note',
      sql`${t.status} = 'open' or (${t.resolutionNote} is not null and ${t.resolvedAt} is not null)`,
    ),
  ],
);

export type VerificationLogRow = typeof verificationLogs.$inferSelect;
export type FactConflictRow = typeof factConflicts.$inferSelect;
