import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  MAX_EDUCATION_RECORDS,
  MAX_TEST_SCORES,
  type EducationRecord,
  type EducationRecordData,
  type ProfilePlansInput,
  type ProfileResponse,
  type TestScore,
  type TestScoreData,
} from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import { computeCompleteness } from './completeness.js';
import {
  toEducationRecord,
  toProfile,
  toTestScore,
} from './profiles.mapper.js';
import { ProfilesRepository } from './profiles.repository.js';

const notFound = (what: string) =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ERROR_CODES.NOT_FOUND,
    `${what} not found`,
  );

@Injectable()
export class ProfilesService {
  constructor(private readonly repo: ProfilesRepository) {}

  async getMine(userId: string): Promise<ProfileResponse> {
    const row = await this.repo.findByUserId(userId);
    const profile = toProfile(row);
    const [records, scores, documents] = row
      ? await Promise.all([
          this.repo.listEducationRecords(row.id),
          this.repo.listTestScores(row.id),
          this.repo.listPresentDocuments(row.id),
        ])
      : [[], [], []];
    const educationRecords = records.map(toEducationRecord);
    const testScores = scores.map(toTestScore);
    return {
      profile,
      educationRecords,
      testScores,
      completeness: computeCompleteness(
        profile,
        educationRecords,
        testScores,
        documents,
      ),
    };
  }

  async updatePlans(
    userId: string,
    plans: ProfilePlansInput,
  ): Promise<ProfileResponse> {
    await this.repo.upsertPlans(userId, plans);
    return this.getMine(userId);
  }

  async addEducationRecord(
    userId: string,
    data: EducationRecordData,
  ): Promise<EducationRecord> {
    const profileId = await this.repo.ensureProfileId(userId);
    if (
      (await this.repo.countEducationRecords(profileId)) >=
      MAX_EDUCATION_RECORDS
    ) {
      throw this.limit(
        `You can add up to ${MAX_EDUCATION_RECORDS} qualifications`,
      );
    }
    return toEducationRecord(
      await this.repo.insertEducationRecord(profileId, data),
    );
  }

  async updateEducationRecord(
    userId: string,
    id: string,
    data: EducationRecordData,
  ): Promise<EducationRecord> {
    const profile = await this.repo.findByUserId(userId);
    const row =
      profile && (await this.repo.updateEducationRecord(profile.id, id, data));
    if (!row) throw notFound('Qualification');
    return toEducationRecord(row);
  }

  async deleteEducationRecord(userId: string, id: string): Promise<void> {
    const profile = await this.repo.findByUserId(userId);
    if (!profile || !(await this.repo.deleteEducationRecord(profile.id, id)))
      throw notFound('Qualification');
  }

  async addTestScore(userId: string, data: TestScoreData): Promise<TestScore> {
    const profileId = await this.repo.ensureProfileId(userId);
    if ((await this.repo.countTestScores(profileId)) >= MAX_TEST_SCORES) {
      throw this.limit(`You can add up to ${MAX_TEST_SCORES} English tests`);
    }
    return toTestScore(await this.repo.insertTestScore(profileId, data));
  }

  async updateTestScore(
    userId: string,
    id: string,
    data: TestScoreData,
  ): Promise<TestScore> {
    const profile = await this.repo.findByUserId(userId);
    const row =
      profile && (await this.repo.updateTestScore(profile.id, id, data));
    if (!row) throw notFound('Test');
    return toTestScore(row);
  }

  async deleteTestScore(userId: string, id: string): Promise<void> {
    const profile = await this.repo.findByUserId(userId);
    if (!profile || !(await this.repo.deleteTestScore(profile.id, id)))
      throw notFound('Test');
  }

  // ─── Used by other modules (e.g. documents). They call these, never ProfilesRepository. ───

  /** The caller's profile id, creating an empty profile on first use. */
  ensureProfileId(userId: string): Promise<string> {
    return this.repo.ensureProfileId(userId);
  }

  /** The caller's profile id, or null if they haven't saved anything yet. */
  async findProfileId(userId: string): Promise<string | null> {
    return (await this.repo.findByUserId(userId))?.id ?? null;
  }

  /** True if the qualification exists and belongs to this profile. */
  async ownsEducationRecord(profileId: string, id: string): Promise<boolean> {
    return (await this.repo.findEducationRecord(profileId, id)) !== undefined;
  }

  /** True if the English test exists and belongs to this profile. */
  async ownsTestScore(profileId: string, id: string): Promise<boolean> {
    return (await this.repo.findTestScore(profileId, id)) !== undefined;
  }

  private limit(message: string) {
    return new AppException(
      HttpStatus.CONFLICT,
      ERROR_CODES.LIMIT_REACHED,
      message,
    );
  }
}
