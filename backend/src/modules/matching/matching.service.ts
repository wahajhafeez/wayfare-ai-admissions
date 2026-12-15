import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  MATCH_BUCKETS,
  type MatchDetail,
  type MatchesResponse,
  type ProgramDetail,
  type ProgramMatch,
} from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import {
  bucketFor,
  countVerdicts,
  evaluateProgram,
  intakeDeadlines,
  missingForMatching,
  type StudentFacts,
} from './matcher.js';
import { MatchingRepository } from './matching.repository.js';

const notFound = () =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ERROR_CODES.NOT_FOUND,
    'Program not found',
  );
const today = () => new Date().toISOString().slice(0, 10);

/** Explainable matching for the signed-in student (T7). Computed on read; nothing is guessed. */
@Injectable()
export class MatchingService {
  constructor(
    private readonly profiles: ProfilesService,
    private readonly catalog: CatalogService,
    private readonly repo: MatchingRepository,
  ) {}

  private async facts(userId: string): Promise<StudentFacts> {
    const { profile, educationRecords, testScores } =
      await this.profiles.getMine(userId);
    return { profile, educationRecords, testScores };
  }

  /** Active programs in the student's countries at their degree level. */
  private async candidates(facts: StudentFacts): Promise<ProgramDetail[]> {
    const level = facts.profile.targetDegreeLevel;
    if (!level) return [];
    return this.catalog.activePrograms({
      degreeLevel: level,
      countries: facts.profile.destinationCountries,
    });
  }

  private toMatch(
    facts: StudentFacts,
    program: ProgramDetail,
    shortlisted: Set<string>,
  ) {
    const items = evaluateProgram(facts, program);
    const { next, others, allPassed } = intakeDeadlines(
      program.deadlines,
      facts.profile,
      today(),
    );
    const match: ProgramMatch = {
      program: {
        id: program.id,
        name: program.name,
        degreeLevel: program.degreeLevel,
        field: program.field,
        status: program.status,
        university: program.university,
        source: program.source,
        updatedAt: program.updatedAt,
      },
      bucket: bucketFor(items),
      counts: countVerdicts(items),
      nextDeadline: next,
      otherDeadlines: others,
      deadlinesPassed: allPassed,
      shortlisted: shortlisted.has(program.id),
    };
    return { match, items };
  }

  async list(userId: string): Promise<MatchesResponse> {
    const facts = await this.facts(userId);
    const missing = missingForMatching(facts);
    if (missing.length > 0)
      return { profileReady: false, missing, matches: [] };
    const profileId = await this.profiles.findProfileId(userId);
    const [programs, shortlisted] = await Promise.all([
      this.candidates(facts),
      profileId
        ? this.repo.shortlistedIds(profileId)
        : Promise.resolve(new Set<string>()),
    ]);
    const matches = programs
      .map((p) => this.toMatch(facts, p, shortlisted).match)
      .sort(
        (a, b) =>
          MATCH_BUCKETS.indexOf(a.bucket) - MATCH_BUCKETS.indexOf(b.bucket) ||
          a.program.name.localeCompare(b.program.name),
      );
    return { profileReady: true, missing: [], matches };
  }

  async detail(userId: string, programId: string): Promise<MatchDetail> {
    const facts = await this.facts(userId);
    const program = (await this.candidates(facts)).find(
      (p) => p.id === programId,
    );
    if (!program) throw notFound(); // only programs the student could apply to
    const profileId = await this.profiles.findProfileId(userId);
    const shortlisted = profileId
      ? await this.repo.shortlistedIds(profileId)
      : new Set<string>();
    const { match, items } = this.toMatch(facts, program, shortlisted);
    return { ...match, detail: program, items };
  }

  async setShortlisted(
    userId: string,
    programId: string,
    on: boolean,
  ): Promise<void> {
    if (on) {
      await this.detail(userId, programId); // 404 unless it's one of the student's candidates
      await this.repo.add(
        await this.profiles.ensureProfileId(userId),
        programId,
      );
      return;
    }
    const profileId = await this.profiles.findProfileId(userId);
    if (profileId) await this.repo.remove(profileId, programId);
  }

  /** Programs the student shortlisted, with their full details (for the roadmap). */
  async shortlistedPrograms(userId: string): Promise<ProgramDetail[]> {
    const profileId = await this.profiles.findProfileId(userId);
    if (!profileId) return [];
    const ids = await this.repo.shortlistedIds(profileId);
    const facts = await this.facts(userId);
    return (await this.candidates(facts)).filter((p) => ids.has(p.id));
  }
}
