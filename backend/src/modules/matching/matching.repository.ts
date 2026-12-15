import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import { shortlistedPrograms } from '../../database/schema/index.js';

@Injectable()
export class MatchingRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async shortlistedIds(profileId: string): Promise<Set<string>> {
    const rows = await this.db
      .select({ programId: shortlistedPrograms.programId })
      .from(shortlistedPrograms)
      .where(eq(shortlistedPrograms.profileId, profileId));
    return new Set(rows.map((r) => r.programId));
  }

  async add(profileId: string, programId: string): Promise<void> {
    await this.db
      .insert(shortlistedPrograms)
      .values({ profileId, programId })
      .onConflictDoNothing();
  }

  async remove(profileId: string, programId: string): Promise<void> {
    await this.db
      .delete(shortlistedPrograms)
      .where(
        and(
          eq(shortlistedPrograms.profileId, profileId),
          eq(shortlistedPrograms.programId, programId),
        ),
      );
  }
}
