import { Inject, Injectable } from '@nestjs/common';
import type { SourceStatus } from '@wayfare/shared';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  lt,
  lte,
  ne,
  or,
  type SQL,
  isNull,
} from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import { sources, type SourceRow } from '../../database/schema/index.js';

export type Tx = Pick<Database, 'insert' | 'update' | 'select'>;

export type SourceValues = Omit<
  typeof sources.$inferInsert,
  'id' | 'createdAt' | 'updatedAt'
>;

@Injectable()
export class SourcesRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async findById(id: string, tx: Tx = this.db): Promise<SourceRow | undefined> {
    const [row] = await tx
      .select()
      .from(sources)
      .where(eq(sources.id, id))
      .limit(1);
    return row;
  }

  findByIds(ids: readonly string[]): Promise<SourceRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db
      .select()
      .from(sources)
      .where(inArray(sources.id, [...new Set(ids)]));
  }

  /** Newest first; `cursor` is the last id of the previous page (UUID v7 is time-ordered). */
  list(filter: {
    cursor?: string | undefined;
    limit: number;
    status?: SourceStatus | undefined;
    stale?: boolean | undefined;
    now: Date;
  }): Promise<SourceRow[]> {
    const where: SQL[] = [];
    if (filter.cursor) where.push(lt(sources.id, filter.cursor));
    if (filter.status) where.push(eq(sources.status, filter.status));
    if (filter.stale === true) {
      const staleBy = or(
        lt(sources.nextVerificationDue, filter.now),
        ne(sources.status, 'active'),
      );
      if (staleBy) where.push(staleBy);
    }
    if (filter.stale === false) {
      where.push(gte(sources.nextVerificationDue, filter.now));
      where.push(eq(sources.status, 'active'));
    }
    return this.db
      .select()
      .from(sources)
      .where(and(...where))
      .orderBy(desc(sources.id))
      .limit(filter.limit + 1);
  }

  async insert(values: SourceValues, tx: Tx = this.db): Promise<SourceRow> {
    const [row] = await tx.insert(sources).values(values).returning();
    if (!row) throw new Error('Source insert returned no row');
    return row;
  }

  async update(
    id: string,
    values: SourceValues,
    tx: Tx = this.db,
  ): Promise<SourceRow | undefined> {
    const [row] = await tx
      .update(sources)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(sources.id, id))
      .returning();
    return row;
  }

  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(tx));
  }

  listByStatus(status: SourceStatus, limit: number): Promise<SourceRow[]> {
    return this.db
      .select()
      .from(sources)
      .where(eq(sources.status, status))
      .orderBy(asc(sources.nextVerificationDue))
      .limit(limit);
  }

  /** Active sources whose re-verification date is before `until`, most overdue first. */
  listActiveDueBefore(until: Date, limit: number): Promise<SourceRow[]> {
    return this.db
      .select()
      .from(sources)
      .where(
        and(
          eq(sources.status, 'active'),
          lte(sources.nextVerificationDue, until),
        ),
      )
      .orderBy(asc(sources.nextVerificationDue))
      .limit(limit);
  }

  listActiveWithoutBaseline(limit: number): Promise<SourceRow[]> {
    return this.db
      .select()
      .from(sources)
      .where(and(eq(sources.status, 'active'), isNull(sources.contentHash)))
      .orderBy(asc(sources.lastVerifiedAt))
      .limit(limit);
  }

  /** Partial update used by manual verification and the re-verification job. */
  async patch(
    id: string,
    values: Partial<
      Pick<
        typeof sources.$inferInsert,
        | 'status'
        | 'lastVerifiedAt'
        | 'nextVerificationDue'
        | 'contentHash'
        | 'lastCheckedAt'
        | 'checkFailures'
        | 'verifiedByUserId'
      >
    >,
    tx: Tx = this.db,
  ): Promise<SourceRow | undefined> {
    const [row] = await tx
      .update(sources)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(sources.id, id))
      .returning();
    return row;
  }
}
