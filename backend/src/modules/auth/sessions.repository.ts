import { Inject, Injectable } from '@nestjs/common';
import type { UserRole } from '@wayfare/shared';
import { and, eq, gt, isNull, lte } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import { sessions, users } from '../../database/schema/index.js';

export interface ActiveSession {
  sessionId: string;
  userId: string;
  role: UserRole;
}

@Injectable()
export class SessionsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async insert(
    values: {
      userId: string;
      tokenHash: string;
      expiresAt: Date;
      ip: string | null;
      userAgent: string | null;
    },
    tx: Pick<Database, 'insert'> = this.db,
  ): Promise<void> {
    await tx.insert(sessions).values(values);
  }

  /** Unexpired session whose user still exists and isn't soft-deleted. */
  async findActiveByTokenHash(
    tokenHash: string,
    now: Date,
  ): Promise<ActiveSession | undefined> {
    const [row] = await this.db
      .select({ sessionId: sessions.id, userId: users.id, role: users.role })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          gt(sessions.expiresAt, now),
          isNull(users.deletedAt),
        ),
      )
      .limit(1);
    return row;
  }

  async deleteById(sessionId: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.id, sessionId));
  }

  /** All expired sessions, any user. Returns how many were removed. */
  async deleteExpired(now: Date): Promise<number> {
    const rows = await this.db
      .delete(sessions)
      .where(lte(sessions.expiresAt, now))
      .returning({ id: sessions.id });
    return rows.length;
  }

  /** Every session of one user — after a password or role change made outside the app. */
  async deleteAllForUser(
    userId: string,
    tx: Pick<Database, 'delete'> = this.db,
  ): Promise<number> {
    const rows = await tx
      .delete(sessions)
      .where(eq(sessions.userId, userId))
      .returning({ id: sessions.id });
    return rows.length;
  }

  async deleteExpiredForUser(userId: string, now: Date): Promise<void> {
    await this.db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), lte(sessions.expiresAt, now)));
  }
}
