import { Injectable } from '@nestjs/common';
import type {
  FactEntityType,
  VerificationAction,
  VerificationLog,
} from '@wayfare/shared';
import type { VerificationLogRow } from '../../database/schema/index.js';
import { VerificationRepository, type Tx } from './verification.repository.js';

/** Who changed a fact: an admin, or the re-verification job. */
export type LogActor = { type: 'user'; userId: string } | { type: 'job' };

export interface LogEntry {
  sourceId: string | null;
  entityType: FactEntityType;
  entityId: string;
  action: VerificationAction;
  previousValue?: unknown;
  newValue?: unknown;
  actor: LogActor;
  note?: string | null | undefined;
}

/** Rows are stored as JSON snapshots; Dates become ISO strings. */
const snapshot = (value: unknown) =>
  value === undefined || value === null
    ? null
    : (JSON.parse(JSON.stringify(value)) as unknown);

/**
 * Writes the append-only change history of sources and facts (T6). Callers pass their transaction
 * so a fact and its history commit together.
 */
@Injectable()
export class VerificationLogsService {
  constructor(private readonly repo: VerificationRepository) {}

  record(entry: LogEntry, tx: Tx): Promise<void> {
    return this.repo.insertLog(
      {
        sourceId: entry.sourceId,
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        previousValue: snapshot(entry.previousValue),
        newValue: snapshot(entry.newValue),
        actorType: entry.actor.type,
        actorUserId: entry.actor.type === 'user' ? entry.actor.userId : null,
        note: entry.note ?? null,
      },
      tx,
    );
  }

  async forSource(sourceId: string, limit = 100): Promise<VerificationLog[]> {
    return (await this.repo.listLogsForSource(sourceId, limit)).map(toLog);
  }

  async forEntity(
    entityType: FactEntityType,
    entityId: string,
    limit = 100,
  ): Promise<VerificationLog[]> {
    return (await this.repo.listLogsForEntity(entityType, entityId, limit)).map(
      toLog,
    );
  }
}

export function toLog(row: VerificationLogRow): VerificationLog {
  return {
    id: row.id,
    sourceId: row.sourceId,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    previousValue: row.previousValue ?? null,
    newValue: row.newValue ?? null,
    actorType: row.actorType,
    actorUserId: row.actorUserId,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}
