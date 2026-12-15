import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import { auditLogs } from '../../database/schema/index.js';

export interface AuditEntry {
  action: string;
  actorUserId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  requestId?: string | null;
}

/** Writes append-only audit rows. Never put secrets, tokens or document contents in metadata. */
@Injectable()
export class AuditService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async record(
    entry: AuditEntry,
    tx: Pick<Database, 'insert'> = this.db,
  ): Promise<void> {
    await tx.insert(auditLogs).values({
      action: entry.action,
      actorUserId: entry.actorUserId ?? null,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata ?? {},
      ip: entry.ip ?? null,
      requestId: entry.requestId ?? null,
    });
  }

  /** How many times `actorUserId` did `action` since `since` (used for per-user daily caps). */
  async countSince(
    actorUserId: string,
    action: string,
    since: Date,
  ): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.actorUserId, actorUserId),
          eq(auditLogs.action, action),
          gte(auditLogs.createdAt, since),
        ),
      );
    return row?.n ?? 0;
  }
}
