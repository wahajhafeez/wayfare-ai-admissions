import { Inject, Injectable } from '@nestjs/common';
import type {
  EducationRecordData,
  ProfilePlansInput,
  TestScoreData,
} from '@wayfare/shared';
import { and, asc, count, eq, isNull, notInArray } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import {
  documents,
  educationRecords,
  profiles,
  testScores,
  type EducationRecordRow,
  type ProfileRow,
  type TestScoreRow,
} from '../../database/schema/index.js';

@Injectable()
export class ProfilesRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async findByUserId(userId: string): Promise<ProfileRow | undefined> {
    const [row] = await this.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, userId))
      .limit(1);
    return row;
  }

  /** Returns the student's profile id, creating an empty profile on first use. */
  async ensureProfileId(userId: string): Promise<string> {
    const [row] = await this.db
      .insert(profiles)
      .values({ userId })
      .onConflictDoUpdate({ target: profiles.userId, set: { userId } }) // no-op update so RETURNING yields the row
      .returning({ id: profiles.id });
    if (!row) throw new Error('Profile upsert returned no row');
    return row.id;
  }

  async upsertPlans(userId: string, plans: ProfilePlansInput): Promise<void> {
    await this.db
      .insert(profiles)
      .values({ userId, ...plans })
      .onConflictDoUpdate({
        target: profiles.userId,
        set: { ...plans, updatedAt: new Date() },
      });
  }

  listEducationRecords(profileId: string): Promise<EducationRecordRow[]> {
    return this.db
      .select()
      .from(educationRecords)
      .where(eq(educationRecords.profileId, profileId))
      .orderBy(
        asc(educationRecords.completionYear),
        asc(educationRecords.createdAt),
      );
  }

  listTestScores(profileId: string): Promise<TestScoreRow[]> {
    return this.db
      .select()
      .from(testScores)
      .where(eq(testScores.profileId, profileId))
      .orderBy(asc(testScores.createdAt));
  }

  async findEducationRecord(
    profileId: string,
    id: string,
  ): Promise<EducationRecordRow | undefined> {
    const [row] = await this.db
      .select()
      .from(educationRecords)
      .where(
        and(
          eq(educationRecords.id, id),
          eq(educationRecords.profileId, profileId),
        ),
      )
      .limit(1);
    return row;
  }

  async findTestScore(
    profileId: string,
    id: string,
  ): Promise<TestScoreRow | undefined> {
    const [row] = await this.db
      .select()
      .from(testScores)
      .where(and(eq(testScores.id, id), eq(testScores.profileId, profileId)))
      .limit(1);
    return row;
  }

  /**
   * Read-only projection of the documents module's table, used only for completeness.
   * Deliberate exception to "a module owns its tables" (see ARCHITECTURE.md, ADR-012): going through
   * DocumentsService would make ProfilesModule and DocumentsModule depend on each other.
   * Writes to `documents` stay in DocumentsRepository.
   */
  listPresentDocuments(profileId: string) {
    return this.db
      .select({
        type: documents.type,
        educationRecordId: documents.educationRecordId,
        testScoreId: documents.testScoreId,
      })
      .from(documents)
      .where(
        and(
          eq(documents.profileId, profileId),
          isNull(documents.deletedAt),
          notInArray(documents.status, ['pending_upload', 'rejected']),
        ),
      );
  }

  async countEducationRecords(profileId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(educationRecords)
      .where(eq(educationRecords.profileId, profileId));
    return row?.n ?? 0;
  }

  async countTestScores(profileId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(testScores)
      .where(eq(testScores.profileId, profileId));
    return row?.n ?? 0;
  }

  async insertEducationRecord(
    profileId: string,
    data: EducationRecordData,
  ): Promise<EducationRecordRow> {
    const [row] = await this.db
      .insert(educationRecords)
      .values({ profileId, ...data })
      .returning();
    if (!row) throw new Error('Insert into education_records returned no row');
    return row;
  }

  /** Scoped by profile, so a student can never touch another student's record. */
  async updateEducationRecord(
    profileId: string,
    id: string,
    data: EducationRecordData,
  ): Promise<EducationRecordRow | undefined> {
    const [row] = await this.db
      .update(educationRecords)
      .set(data)
      .where(
        and(
          eq(educationRecords.id, id),
          eq(educationRecords.profileId, profileId),
        ),
      )
      .returning();
    return row;
  }

  async deleteEducationRecord(profileId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(educationRecords)
      .where(
        and(
          eq(educationRecords.id, id),
          eq(educationRecords.profileId, profileId),
        ),
      )
      .returning({ id: educationRecords.id });
    return rows.length > 0;
  }

  async insertTestScore(
    profileId: string,
    data: TestScoreData,
  ): Promise<TestScoreRow> {
    const [row] = await this.db
      .insert(testScores)
      .values({ profileId, ...data })
      .returning();
    if (!row) throw new Error('Insert into test_scores returned no row');
    return row;
  }

  async updateTestScore(
    profileId: string,
    id: string,
    data: TestScoreData,
  ): Promise<TestScoreRow | undefined> {
    const [row] = await this.db
      .update(testScores)
      .set(data)
      .where(and(eq(testScores.id, id), eq(testScores.profileId, profileId)))
      .returning();
    return row;
  }

  async deleteTestScore(profileId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(testScores)
      .where(and(eq(testScores.id, id), eq(testScores.profileId, profileId)))
      .returning({ id: testScores.id });
    return rows.length > 0;
  }
}
