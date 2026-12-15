import { Inject, Injectable } from '@nestjs/common';
import type { ConflictEntityType, FactEntityType } from '@wayfare/shared';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import {
  factConflicts,
  verificationLogs,
  type FactConflictRow,
  type VerificationLogRow,
} from '../../database/schema/index.js';

export type Tx = Pick<Database, 'insert' | 'update' | 'select'>;
export type LogValues = Omit<
  typeof verificationLogs.$inferInsert,
  'id' | 'createdAt'
>;
export type ConflictValues = Omit<
  typeof factConflicts.$inferInsert,
  'id' | 'createdAt' | 'updatedAt'
>;

/** verification_logs (insert-only) and fact_conflicts. */
@Injectable()
export class VerificationRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async insertLog(values: LogValues, tx: Tx = this.db): Promise<void> {
    await tx.insert(verificationLogs).values(values);
  }

  /** History of a source: its own entries and every fact entry that cites it. Newest first. */
  listLogsForSource(
    sourceId: string,
    limit: number,
  ): Promise<VerificationLogRow[]> {
    return this.db
      .select()
      .from(verificationLogs)
      .where(
        or(
          eq(verificationLogs.sourceId, sourceId),
          and(
            eq(verificationLogs.entityType, 'source'),
            eq(verificationLogs.entityId, sourceId),
          ),
        ),
      )
      .orderBy(desc(verificationLogs.createdAt), desc(verificationLogs.id))
      .limit(limit);
  }

  listLogsForEntity(
    entityType: FactEntityType,
    entityId: string,
    limit: number,
  ): Promise<VerificationLogRow[]> {
    return this.db
      .select()
      .from(verificationLogs)
      .where(
        and(
          eq(verificationLogs.entityType, entityType),
          eq(verificationLogs.entityId, entityId),
        ),
      )
      .orderBy(desc(verificationLogs.createdAt), desc(verificationLogs.id))
      .limit(limit);
  }

  async insertConflict(
    values: ConflictValues,
    tx: Tx = this.db,
  ): Promise<FactConflictRow> {
    const [row] = await tx.insert(factConflicts).values(values).returning();
    if (!row) throw new Error('Conflict insert returned no row');
    return row;
  }

  async findConflict(id: string): Promise<FactConflictRow | undefined> {
    const [row] = await this.db
      .select()
      .from(factConflicts)
      .where(eq(factConflicts.id, id))
      .limit(1);
    return row;
  }

  /** Resolves an open conflict. Undefined when it doesn't exist or is already resolved. */
  async resolveConflict(
    id: string,
    values: { resolvedByUserId: string; resolutionNote: string },
    tx: Tx = this.db,
  ): Promise<FactConflictRow | undefined> {
    const now = new Date();
    const [row] = await tx
      .update(factConflicts)
      .set({ ...values, status: 'resolved', resolvedAt: now, updatedAt: now })
      .where(and(eq(factConflicts.id, id), eq(factConflicts.status, 'open')))
      .returning();
    return row;
  }

  listConflicts(filter: {
    status?: 'open' | 'resolved' | undefined;
    programId?: string | undefined;
    limit: number;
  }): Promise<FactConflictRow[]> {
    const where = [];
    if (filter.status) where.push(eq(factConflicts.status, filter.status));
    if (filter.programId)
      where.push(eq(factConflicts.programId, filter.programId));
    return this.db
      .select()
      .from(factConflicts)
      .where(and(...where))
      .orderBy(desc(factConflicts.id))
      .limit(filter.limit);
  }

  /** Open conflicts touching any of these entities (uses the partial index). */
  openConflictsFor(
    entities: readonly { type: ConflictEntityType; id: string }[],
  ): Promise<Pick<FactConflictRow, 'entityType' | 'entityId'>[]> {
    if (entities.length === 0) return Promise.resolve([]);
    return this.db
      .select({
        entityType: factConflicts.entityType,
        entityId: factConflicts.entityId,
      })
      .from(factConflicts)
      .where(
        and(
          eq(factConflicts.status, 'open'),
          inArray(factConflicts.entityId, [
            ...new Set(entities.map((e) => e.id)),
          ]),
        ),
      );
  }

  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(tx));
  }
}
