import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type AttestationRule,
  type AttestationRuleInput,
  type AttestationStep,
  type AttestationStepInput,
} from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import type {
  AttestationRuleRow,
  AttestationStepRow,
} from '../../database/schema/index.js';
import { AuditService } from '../audit/audit.service.js';
import {
  fieldError,
  SourcesService,
  type Actor,
} from '../verification/sources.service.js';
import { VerificationLogsService } from '../verification/verification-logs.service.js';
import { RoadmapRepository } from './roadmap.repository.js';

const notFound = (what: string) =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ERROR_CODES.NOT_FOUND,
    `${what} not found`,
  );

const stepValues = (i: AttestationStepInput) => ({
  authority: i.authority,
  title: i.title,
  why: i.why,
  requiredDocuments: i.requiredDocuments,
  officialUrl: i.officialUrl ?? null,
  processingDaysMin: i.processingDaysMin ?? null,
  processingDaysMax: i.processingDaysMax ?? null,
  feeNote: i.feeNote ?? null,
  sourceId: i.sourceId,
});

/**
 * Admin maintenance of the attestation rules engine (product rule #3). Steps are sourced facts with
 * verification history; rules say when they apply. Changing these rows changes every student's
 * checklist — no code change.
 */
@Injectable()
export class AttestationService {
  constructor(
    private readonly repo: RoadmapRepository,
    private readonly sources: SourcesService,
    private readonly logs: VerificationLogsService,
    private readonly audit: AuditService,
  ) {}

  async steps(): Promise<AttestationStep[]> {
    const rows = await this.repo.listSteps();
    const refs = await this.sources.refsByIds(rows.map((r) => r.sourceId));
    return rows.flatMap((r) => {
      const source = refs.get(r.sourceId);
      return source ? [toStep(r, source)] : [];
    });
  }

  async rules(): Promise<AttestationRule[]> {
    return (await this.repo.listRules()).map(toRule);
  }

  async saveStep(
    id: string | null,
    input: AttestationStepInput,
    actor: Actor,
  ): Promise<AttestationStep> {
    await this.sources.assertCitable(input.sourceId);
    const row = await this.repo.transaction(async (tx) => {
      const before = id ? await this.repo.findStep(id, tx) : undefined;
      if (id && !before) return undefined;
      const saved = id
        ? await this.repo.updateStep(id, stepValues(input), tx)
        : await this.repo.insertStep(stepValues(input), tx);
      if (!saved) return undefined;
      await this.logs.record(
        {
          sourceId: saved.sourceId,
          entityType: 'attestation_step',
          entityId: saved.id,
          action: id ? 'updated' : 'created',
          previousValue: before,
          newValue: saved,
          actor: { type: 'user', userId: actor.userId },
        },
        tx,
      );
      await this.audit.record(
        {
          action: id ? 'attestation_step.updated' : 'attestation_step.created',
          actorUserId: actor.userId,
          entityType: 'attestation_step',
          entityId: saved.id,
          ip: actor.meta.ip,
          requestId: actor.meta.requestId,
        },
        tx,
      );
      return saved;
    });
    if (!row) throw notFound('Step');
    const refs = await this.sources.refsByIds([row.sourceId]);
    const source = refs.get(row.sourceId);
    if (!source) throw new Error('Step cites a missing source');
    return toStep(row, source);
  }

  async saveRule(
    id: string | null,
    input: AttestationRuleInput,
    actor: Actor,
  ): Promise<AttestationRule> {
    if (!(await this.repo.findStep(input.stepId)))
      throw fieldError('stepId', 'That step doesn’t exist');
    const deps = [...new Set(input.dependsOnStepIds)];
    if (deps.includes(input.stepId))
      throw fieldError('dependsOnStepIds', 'A step can’t depend on itself');
    if ((await this.repo.countSteps(deps)) !== deps.length)
      throw fieldError('dependsOnStepIds', 'Unknown step');
    const values = {
      stepId: input.stepId,
      conditions: input.conditions,
      sequence: input.sequence,
      dependsOnStepIds: deps,
      activeFrom: input.activeFrom ?? null,
      activeTo: input.activeTo ?? null,
    };
    const row = id
      ? await this.repo.updateRule(id, values)
      : await this.repo.insertRule(values);
    if (!row) throw notFound('Rule');
    await this.audit.record({
      action: id ? 'attestation_rule.updated' : 'attestation_rule.created',
      actorUserId: actor.userId,
      entityType: 'attestation_rule',
      entityId: row.id,
      metadata: { stepId: row.stepId },
      ip: actor.meta.ip,
      requestId: actor.meta.requestId,
    });
    return toRule(row);
  }
}

export function toStep(
  r: AttestationStepRow,
  source: AttestationStep['source'],
): AttestationStep {
  return {
    id: r.id,
    authority: r.authority,
    title: r.title,
    why: r.why,
    requiredDocuments: r.requiredDocuments,
    officialUrl: r.officialUrl,
    processingDaysMin: r.processingDaysMin,
    processingDaysMax: r.processingDaysMax,
    feeNote: r.feeNote,
    source,
  };
}

export function toRule(r: AttestationRuleRow): AttestationRule {
  return {
    id: r.id,
    stepId: r.stepId,
    conditions: r.conditions,
    sequence: r.sequence,
    dependsOnStepIds: r.dependsOnStepIds,
    activeFrom: r.activeFrom,
    activeTo: r.activeTo,
  };
}
