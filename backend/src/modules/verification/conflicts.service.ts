import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type Conflict,
  type ConflictEntityType,
  type ConflictInput,
  type ResolveConflictInput,
} from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import type { FactConflictRow } from '../../database/schema/index.js';
import { AuditService } from '../audit/audit.service.js';
import { fieldError, SourcesService, type Actor } from './sources.service.js';
import { VerificationLogsService } from './verification-logs.service.js';
import { VerificationRepository, type Tx } from './verification.repository.js';

const key = (type: string, id: string) => `${type}:${id}`;

/**
 * Two sources disagree about a fact (PDF §13). An admin flags the conflict with both values and
 * resolves it with a note. Nothing here ever changes the fact: fixing it is a separate, logged edit.
 */
@Injectable()
export class ConflictsService {
  constructor(
    private readonly repo: VerificationRepository,
    private readonly sources: SourcesService,
    private readonly logs: VerificationLogsService,
    private readonly audit: AuditService,
  ) {}

  /** The caller (CatalogService) has checked the fact exists and passes its program. */
  async flag(
    input: ConflictInput,
    programId: string | null,
    actor: Actor,
  ): Promise<Conflict> {
    const refs = await this.sources.refsByIds([
      input.sourceAId,
      input.sourceBId,
    ]);
    if (!refs.has(input.sourceAId))
      throw fieldError('sourceAId', 'That source doesn’t exist');
    if (!refs.has(input.sourceBId))
      throw fieldError('sourceBId', 'That source doesn’t exist');

    const row = await this.repo.transaction(async (tx) => {
      const created = await this.repo.insertConflict(
        {
          entityType: input.entityType,
          entityId: input.entityId,
          programId,
          field: input.field,
          sourceAId: input.sourceAId,
          valueA: input.valueA,
          sourceBId: input.sourceBId,
          valueB: input.valueB,
          note: input.note ?? null,
          flaggedByUserId: actor.userId,
        },
        tx,
      );
      await this.logs.record(
        {
          sourceId: input.sourceAId,
          entityType: input.entityType,
          entityId: input.entityId,
          action: 'conflict_flagged',
          newValue: {
            conflictId: created.id,
            field: input.field,
            a: { sourceId: input.sourceAId, value: input.valueA },
            b: { sourceId: input.sourceBId, value: input.valueB },
          },
          actor: { type: 'user', userId: actor.userId },
          note: input.note ?? null,
        },
        tx,
      );
      await this.auditRow('conflict.flagged', created.id, actor, tx);
      return created;
    });
    return this.toConflict(row);
  }

  async resolve(
    id: string,
    input: ResolveConflictInput,
    actor: Actor,
  ): Promise<Conflict> {
    const row = await this.repo.transaction(async (tx) => {
      const resolved = await this.repo.resolveConflict(
        id,
        {
          resolvedByUserId: actor.userId,
          resolutionNote: input.resolutionNote,
        },
        tx,
      );
      if (!resolved) return undefined;
      await this.logs.record(
        {
          sourceId: resolved.sourceAId,
          entityType: resolved.entityType,
          entityId: resolved.entityId,
          action: 'conflict_resolved',
          newValue: { conflictId: resolved.id, field: resolved.field },
          actor: { type: 'user', userId: actor.userId },
          note: input.resolutionNote,
        },
        tx,
      );
      await this.auditRow('conflict.resolved', resolved.id, actor, tx);
      return resolved;
    });
    if (!row) {
      const exists = await this.repo.findConflict(id);
      throw exists
        ? new AppException(
            HttpStatus.CONFLICT,
            ERROR_CODES.CONFLICT,
            'This conflict is already resolved',
          )
        : new AppException(
            HttpStatus.NOT_FOUND,
            ERROR_CODES.NOT_FOUND,
            'Conflict not found',
          );
    }
    return this.toConflict(row);
  }

  async list(filter: {
    status?: 'open' | 'resolved' | undefined;
    programId?: string | undefined;
  }): Promise<Conflict[]> {
    const rows = await this.repo.listConflicts({ ...filter, limit: 200 });
    const refs = await this.sources.refsByIds(
      rows.flatMap((r) => [r.sourceAId, r.sourceBId]),
    );
    return rows.flatMap((r) => {
      const a = refs.get(r.sourceAId);
      const b = refs.get(r.sourceBId);
      return a && b ? [this.map(r, a, b)] : [];
    });
  }

  /** Keys `"<entityType>:<id>"` of the given facts that have an open conflict. */
  async openKeys(
    entities: readonly { type: ConflictEntityType; id: string }[],
  ): Promise<Set<string>> {
    const rows = await this.repo.openConflictsFor(entities);
    return new Set(rows.map((r) => key(r.entityType, r.entityId)));
  }

  private async toConflict(row: FactConflictRow): Promise<Conflict> {
    const refs = await this.sources.refsByIds([row.sourceAId, row.sourceBId]);
    const a = refs.get(row.sourceAId);
    const b = refs.get(row.sourceBId);
    if (!a || !b) throw new Error('Conflict cites a missing source');
    return this.map(row, a, b);
  }

  private map(
    row: FactConflictRow,
    a: Conflict['sourceA'],
    b: Conflict['sourceB'],
  ): Conflict {
    const open = row.status === 'open';
    return {
      id: row.id,
      // fact_conflicts_not_a_source (DB check) guarantees this is a fact type.
      entityType: row.entityType as ConflictEntityType,
      entityId: row.entityId,
      programId: row.programId,
      field: row.field,
      sourceA: { ...a, hasConflict: open },
      valueA: row.valueA,
      sourceB: { ...b, hasConflict: open },
      valueB: row.valueB,
      status: row.status,
      note: row.note,
      flaggedAt: row.createdAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      resolutionNote: row.resolutionNote,
    };
  }

  private auditRow(action: string, entityId: string, actor: Actor, tx: Tx) {
    return this.audit.record(
      {
        action,
        actorUserId: actor.userId,
        entityType: 'fact_conflict',
        entityId,
        ip: actor.meta.ip,
        requestId: actor.meta.requestId,
      },
      tx,
    );
  }
}

export const conflictKey = key;
