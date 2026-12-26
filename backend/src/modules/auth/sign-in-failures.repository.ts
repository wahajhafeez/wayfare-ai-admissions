import { Inject, Injectable } from '@nestjs/common';
import { eq, lt, sql } from 'drizzle-orm';
import { DB, type Database } from '../../database/database.module.js';
import {
  signInFailures,
  type SignInFailureRow,
} from '../../database/schema/index.js';

/** Per-email failed sign-in counter behind the lockout policy (see AuthService). */
@Injectable()
export class SignInFailuresRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async find(email: string): Promise<SignInFailureRow | undefined> {
    const [row] = await this.db
      .select()
      .from(signInFailures)
      .where(eq(signInFailures.email, email))
      .limit(1);
    return row;
  }

  /**
   * One more failure, atomically. Starts a new window when the last failure is older than
   * `windowMs`; locks until `lockMs` from now once `threshold` failures sit inside the window.
   * Returns the row after the update so the caller can audit a lock that just started.
   */
  async recordFailure(
    email: string,
    now: Date,
    policy: { windowMs: number; threshold: number; lockMs: number },
  ): Promise<SignInFailureRow> {
    const windowStart = new Date(now.getTime() - policy.windowMs);
    const lockedUntil = new Date(now.getTime() + policy.lockMs);
    const [row] = await this.db
      .insert(signInFailures)
      .values({ email, failures: 1, firstFailedAt: now, lastFailedAt: now })
      .onConflictDoUpdate({
        target: signInFailures.email,
        set: {
          failures: sql`case when ${signInFailures.lastFailedAt} < ${windowStart} then 1 else ${signInFailures.failures} + 1 end`,
          firstFailedAt: sql`case when ${signInFailures.lastFailedAt} < ${windowStart} then ${now} else ${signInFailures.firstFailedAt} end`,
          lastFailedAt: now,
          lockedUntil: sql`case when (case when ${signInFailures.lastFailedAt} < ${windowStart} then 1 else ${signInFailures.failures} + 1 end) >= ${policy.threshold} then ${lockedUntil} else ${signInFailures.lockedUntil} end`,
        },
      })
      .returning();
    if (!row) throw new Error('Upsert into sign_in_failures returned no row');
    return row;
  }

  async clear(email: string): Promise<void> {
    await this.db.delete(signInFailures).where(eq(signInFailures.email, email));
  }

  /** Maintenance: rows with no failure in the last `olderThan` are noise. */
  async deleteStale(olderThan: Date): Promise<number> {
    const rows = await this.db
      .delete(signInFailures)
      .where(lt(signInFailures.lastFailedAt, olderThan))
      .returning({ email: signInFailures.email });
    return rows.length;
  }
}
