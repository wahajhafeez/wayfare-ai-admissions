import { SOURCE_STATUSES, SOURCE_TYPES } from '@wayfare/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.js';
import { createdAt, id, updatedAt } from './columns.js';
import { confidence } from './documents.js';

/** Highest priority first (PDF §13). */
export const sourceType = pgEnum('source_type', SOURCE_TYPES);
export const sourceStatus = pgEnum('source_status', SOURCE_STATUSES);

/**
 * Where a fact comes from and how fresh it is (product rule #2). Every fact-bearing row has a
 * not-null `source_id` → here, `on delete restrict`. One row per page URL. Created in T5; the
 * re-verification workflow, verification_logs and fact_conflicts arrive with T6.
 */
export const sources = pgTable(
  'sources',
  {
    id: id(),
    sourceUrl: text('source_url').notNull(),
    sourceType: sourceType('source_type').notNull(),
    publisher: text('publisher').notNull(),
    title: text('title').notNull(),
    confidence: confidence('confidence').notNull(),
    status: sourceStatus('status').notNull().default('active'),
    lastVerifiedAt: timestamp('last_verified_at', {
      withTimezone: true,
    }).notNull(),
    nextVerificationDue: timestamp('next_verification_due', {
      withTimezone: true,
    }).notNull(),
    effectiveDate: date('effective_date'),
    /** Hash of the page's visible text, recorded by re-verification (T6). Null = take a new baseline. */
    contentHash: text('content_hash'),
    /** Last automatic check by the re-verification job (T6). */
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
    /** Consecutive failed automatic checks; reset on success or manual verification. */
    checkFailures: smallint('check_failures').notNull().default(0),
    verifiedByUserId: uuid('verified_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('sources_source_url_key').on(t.sourceUrl),
    index('sources_next_verification_due_idx').on(t.nextVerificationDue),
    index('sources_verified_by_user_id_idx').on(t.verifiedByUserId),
    check(
      'sources_due_after_verified',
      sql`${t.nextVerificationDue} > ${t.lastVerifiedAt}`,
    ),
    check('sources_https_url', sql`${t.sourceUrl} like 'https://%'`),
  ],
);

export type SourceRow = typeof sources.$inferSelect;
