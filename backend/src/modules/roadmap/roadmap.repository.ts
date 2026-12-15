import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, notInArray } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import {
  attestationRules,
  attestationSteps,
  roadmaps,
  roadmapTasks,
  type AttestationRuleRow,
  type AttestationStepRow,
  type RoadmapRow,
  type RoadmapTaskRow,
} from '../../database/schema/index.js';
import type { PlannedTask } from './engine.js';

export type Tx = Pick<Database, 'insert' | 'update' | 'select' | 'delete'>;
type StepValues = Omit<
  typeof attestationSteps.$inferInsert,
  'id' | 'createdAt' | 'updatedAt'
>;
type RuleValues = Omit<
  typeof attestationRules.$inferInsert,
  'id' | 'createdAt' | 'updatedAt'
>;

@Injectable()
export class RoadmapRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(tx));
  }

  // ─── Attestation rules data ─────────────────────────────────────────────────

  listSteps(): Promise<AttestationStepRow[]> {
    return this.db
      .select()
      .from(attestationSteps)
      .orderBy(asc(attestationSteps.title));
  }

  async findStep(
    id: string,
    tx: Tx = this.db,
  ): Promise<AttestationStepRow | undefined> {
    const [row] = await tx
      .select()
      .from(attestationSteps)
      .where(eq(attestationSteps.id, id))
      .limit(1);
    return row;
  }

  async countSteps(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    return (
      await this.db
        .select({ id: attestationSteps.id })
        .from(attestationSteps)
        .where(inArray(attestationSteps.id, ids))
    ).length;
  }

  async insertStep(
    values: StepValues,
    tx: Tx = this.db,
  ): Promise<AttestationStepRow> {
    const [row] = await tx.insert(attestationSteps).values(values).returning();
    if (!row) throw new Error('Step insert returned no row');
    return row;
  }

  async updateStep(
    id: string,
    values: StepValues,
    tx: Tx = this.db,
  ): Promise<AttestationStepRow | undefined> {
    const [row] = await tx
      .update(attestationSteps)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(attestationSteps.id, id))
      .returning();
    return row;
  }

  listRules(): Promise<AttestationRuleRow[]> {
    return this.db
      .select()
      .from(attestationRules)
      .orderBy(asc(attestationRules.sequence), asc(attestationRules.id));
  }

  async findRule(
    id: string,
    tx: Tx = this.db,
  ): Promise<AttestationRuleRow | undefined> {
    const [row] = await tx
      .select()
      .from(attestationRules)
      .where(eq(attestationRules.id, id))
      .limit(1);
    return row;
  }

  async insertRule(
    values: RuleValues,
    tx: Tx = this.db,
  ): Promise<AttestationRuleRow> {
    const [row] = await tx.insert(attestationRules).values(values).returning();
    if (!row) throw new Error('Rule insert returned no row');
    return row;
  }

  async updateRule(
    id: string,
    values: RuleValues,
    tx: Tx = this.db,
  ): Promise<AttestationRuleRow | undefined> {
    const [row] = await tx
      .update(attestationRules)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(attestationRules.id, id))
      .returning();
    return row;
  }

  // ─── Roadmaps ───────────────────────────────────────────────────────────────

  async findRoadmap(profileId: string): Promise<RoadmapRow | undefined> {
    const [row] = await this.db
      .select()
      .from(roadmaps)
      .where(eq(roadmaps.profileId, profileId))
      .limit(1);
    return row;
  }

  listTasks(roadmapId: string): Promise<RoadmapTaskRow[]> {
    return this.db
      .select()
      .from(roadmapTasks)
      .where(eq(roadmapTasks.roadmapId, roadmapId))
      .orderBy(
        asc(roadmapTasks.weekIndex),
        asc(roadmapTasks.dueOn),
        asc(roadmapTasks.key),
      );
  }

  /**
   * Replaces the plan in place: tasks are matched by `key`, so a student's progress survives a
   * regeneration; tasks no longer in the plan are removed (they belong to the student's roadmap).
   */
  saveRoadmap(
    profileId: string,
    anchorDeadline: string | null,
    tasks: PlannedTask[],
    now: Date,
  ): Promise<RoadmapRow> {
    return this.db.transaction(async (tx) => {
      const [roadmap] = await tx
        .insert(roadmaps)
        .values({ profileId, anchorDeadline, generatedAt: now })
        .onConflictDoUpdate({
          target: roadmaps.profileId,
          set: { anchorDeadline, generatedAt: now, updatedAt: now },
        })
        .returning();
      if (!roadmap) throw new Error('Roadmap upsert returned no row');
      const keys = tasks.map((t) => t.key);
      await tx
        .delete(roadmapTasks)
        .where(
          keys.length
            ? and(
                eq(roadmapTasks.roadmapId, roadmap.id),
                notInArray(roadmapTasks.key, keys),
              )
            : eq(roadmapTasks.roadmapId, roadmap.id),
        );
      for (const t of tasks) {
        const values = {
          kind: t.kind,
          title: t.title,
          why: t.why,
          weekIndex: t.weekIndex,
          dueOn: t.dueOn,
          programId: t.programId,
          sourceId: t.sourceId,
          dependsOnKeys: t.dependsOnKeys,
          atRisk: t.atRisk,
        };
        await tx
          .insert(roadmapTasks)
          .values({ roadmapId: roadmap.id, key: t.key, ...values })
          .onConflictDoUpdate({
            target: [roadmapTasks.roadmapId, roadmapTasks.key],
            set: { ...values, updatedAt: now },
          });
      }
      return roadmap;
    });
  }

  /** Updates a task only if it belongs to this profile's roadmap. */
  async setTaskStatus(
    profileId: string,
    taskId: string,
    status: RoadmapTaskRow['status'],
  ): Promise<RoadmapTaskRow | undefined> {
    const roadmap = await this.findRoadmap(profileId);
    if (!roadmap) return undefined;
    const [row] = await this.db
      .update(roadmapTasks)
      .set({ status, updatedAt: new Date() })
      .where(
        and(
          eq(roadmapTasks.id, taskId),
          eq(roadmapTasks.roadmapId, roadmap.id),
        ),
      )
      .returning();
    return row;
  }
}
