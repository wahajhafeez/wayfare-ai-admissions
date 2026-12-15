import { index, pgTable, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { programs } from './catalog.js';
import { createdAt, id } from './columns.js';
import { profiles } from './profile.js';

/**
 * Programs a student chose to work towards (T7). Matches themselves are computed on read from the
 * profile and the verified catalog — deterministic, so nothing is stored that could go stale.
 */
export const shortlistedPrograms = pgTable(
  'shortlisted_programs',
  {
    id: id(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('shortlisted_programs_profile_program_key').on(
      t.profileId,
      t.programId,
    ),
    index('shortlisted_programs_program_id_idx').on(t.programId),
  ],
);

export type ShortlistedProgramRow = typeof shortlistedPrograms.$inferSelect;
