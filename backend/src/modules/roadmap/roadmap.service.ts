import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type ChecklistStep,
  type PortalType,
  type ProgramDetail,
  type Roadmap,
  type RoadmapResponse,
  type RoadmapTask,
  type TaskStatus,
} from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import type {
  RoadmapRow,
  RoadmapTaskRow,
} from '../../database/schema/index.js';
import { BillingService } from '../billing/billing.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import type { StudentFacts } from '../matching/matcher.js';
import { MatchingService } from '../matching/matching.service.js';
import { ProfilesService } from '../profiles/profiles.service.js';
import { SourcesService } from '../verification/sources.service.js';
import { AttestationService } from './attestation.service.js';
import {
  diffAgainstLivePlan,
  generatePlan,
  resolveChecklist,
} from './engine.js';
import { RoadmapRepository } from './roadmap.repository.js';

const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/** Everything the plan is built from, read once per request. */
interface PlanInputs {
  facts: StudentFacts;
  programs: ProgramDetail[];
  checklist: ChecklistStep[];
}

/** The student's roadmap and task board (T8/T9). Generating it needs the one-time assessment (T10). */
@Injectable()
export class RoadmapService {
  constructor(
    private readonly repo: RoadmapRepository,
    private readonly attestation: AttestationService,
    private readonly matching: MatchingService,
    private readonly profiles: ProfilesService,
    private readonly catalog: CatalogService,
    private readonly sources: SourcesService,
    private readonly billing: BillingService,
  ) {}

  private async inputs(userId: string, today: string): Promise<PlanInputs> {
    const [mine, rules, steps, programs, portals] = await Promise.all([
      this.profiles.getMine(userId),
      this.attestation.rules(),
      this.attestation.steps(),
      this.matching.shortlistedPrograms(userId),
      this.catalog.listPortals(),
    ]);
    const facts: StudentFacts = {
      profile: mine.profile,
      educationRecords: mine.educationRecords,
      testScores: mine.testScores,
    };
    const portalTypes: PortalType[] = programs
      .map((p) => portals.find((x) => x.id === p.portal?.id)?.type)
      .filter((t): t is PortalType => t !== undefined);
    return {
      facts,
      programs,
      checklist: resolveChecklist(rules, steps, { facts, portalTypes, today }),
    };
  }

  async mine(userId: string): Promise<RoadmapResponse> {
    const hasAssessment = await this.billing.hasAssessment(userId);
    const profileId = await this.profiles.findProfileId(userId);
    const row = profileId ? await this.repo.findRoadmap(profileId) : undefined;
    if (!row || !hasAssessment) return { roadmap: null, hasAssessment };
    return {
      roadmap: await this.toRoadmap(
        row,
        await this.inputs(userId, dayOf(new Date())),
      ),
      hasAssessment,
    };
  }

  /** Builds or rebuilds the plan from the shortlist. Progress on tasks with the same key is kept. */
  async generate(userId: string): Promise<RoadmapResponse> {
    await this.billing.requireAssessment(userId);
    // One clock reading: the stored build time and the plan's "today" must be the same day, or
    // the comparison in toRoadmap would report a fresh plan as outdated around midnight UTC.
    const now = new Date();
    const inputs = await this.inputs(userId, dayOf(now));
    if (inputs.programs.length === 0) {
      throw new AppException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ERROR_CODES.VALIDATION_FAILED,
        'Add at least one program to your list first (Matches → Add to my list).',
      );
    }
    const plan = generatePlan(
      inputs.facts,
      inputs.programs,
      inputs.checklist,
      dayOf(now),
    );
    const row = await this.repo.saveRoadmap(
      await this.profiles.ensureProfileId(userId),
      plan.anchorDeadline,
      plan.tasks,
      now,
    );
    return { roadmap: await this.toRoadmap(row, inputs), hasAssessment: true };
  }

  async setTaskStatus(
    userId: string,
    taskId: string,
    status: TaskStatus,
  ): Promise<RoadmapTask> {
    await this.billing.requireAssessment(userId);
    const profileId = await this.profiles.findProfileId(userId);
    const row = profileId
      ? await this.repo.setTaskStatus(profileId, taskId, status)
      : undefined;
    const roadmap =
      row && profileId ? await this.repo.findRoadmap(profileId) : undefined;
    const task = roadmap
      ? (
          await this.toRoadmap(
            roadmap,
            await this.inputs(userId, dayOf(new Date())),
          )
        ).tasks.find((x) => x.id === taskId)
      : undefined;
    if (!task)
      throw new AppException(
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
        'Task not found',
      );
    return task;
  }

  /**
   * The saved tasks, checked against today's facts on every read (product rule 2). The plan is
   * rebuilt in memory for the day it was saved, so only a real change shows up: a moved or
   * retired deadline, a changed step, a different shortlist or profile. A task's source is the
   * live fact's, so an open conflict or a stale page is shown on the task that relies on it.
   */
  private async toRoadmap(
    row: RoadmapRow,
    inputs: PlanInputs,
  ): Promise<Roadmap> {
    const tasks = await this.repo.listTasks(row.id);
    const live = generatePlan(
      inputs.facts,
      inputs.programs,
      inputs.checklist,
      dayOf(row.generatedAt),
    ).tasks;
    const liveByKey = new Map(live.map((x) => [x.key, x]));
    const { changedKeys, isOutdated } = diffAgainstLivePlan(tasks, live);
    // A task that is no longer planned has no live fact; fall back to its page's freshness.
    const refs = await this.sources.refsByIds(
      tasks.flatMap((x) =>
        x.sourceId && !liveByKey.has(x.key) ? [x.sourceId] : [],
      ),
    );
    return {
      id: row.id,
      generatedAt: row.generatedAt.toISOString(),
      anchorDeadline: row.anchorDeadline,
      tasks: tasks.map((x) => {
        const now = liveByKey.get(x.key);
        const source = now
          ? now.source
          : x.sourceId
            ? (refs.get(x.sourceId) ?? null)
            : null;
        return toTask(x, source, changedKeys.has(x.key));
      }),
      checklist: inputs.checklist,
      isOutdated,
    };
  }
}

function toTask(
  t: RoadmapTaskRow,
  source: RoadmapTask['source'],
  changedSincePlan: boolean,
): RoadmapTask {
  return {
    id: t.id,
    key: t.key,
    kind: t.kind,
    title: t.title,
    why: t.why,
    weekIndex: t.weekIndex,
    dueOn: t.dueOn,
    status: t.status,
    programId: t.programId,
    source,
    dependsOnKeys: t.dependsOnKeys,
    atRisk: t.atRisk,
    changedSincePlan,
  };
}
