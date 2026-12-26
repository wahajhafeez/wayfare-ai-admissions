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
   * Reserve one sign-in attempt for this email, atomically, BEFORE the password is checked, so a
   * parallel burst cannot verify more than `threshold` passwords per window. The row counts attempts
   * since the last success (a success deletes it). The window starts at the first attempt; it resets
   * once `windowMs` have passed since then or an earlier lock has expired. The `threshold`-th attempt
   * sets `locked_until`; while that lies in the future nothing is updated and `undefined` comes back,
   * which the caller answers with 429. Returns the row after the update otherwise.
   */
  async reserveAttempt(
    email: string,
    now: Date,
    policy: { windowMs: number; threshold: number; lockMs: number },
  ): Promise<SignInFailureRow | undefined> {
    // Dates inside sql`` templates are sent as plain parameters, so they go as ISO text with a cast
    // (the driver's own Date mapping only applies to column-typed values).
    const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;
    const nowTs = ts(now);
    const windowStart = ts(new Date(now.getTime() - policy.windowMs));
    const lockedUntil = ts(new Date(now.getTime() + policy.lockMs));
    const t = signInFailures;
    const reset = sql`(${t.firstFailedAt} <= ${windowStart} or ${t.lockedUntil} <= ${nowTs})`;
    const nextCount = sql`case when ${reset} then 1 else ${t.failures} + 1 end`;
    const [row] = await this.db
      .insert(t)
      .values({ email, failures: 1, firstFailedAt: now, lastFailedAt: now })
      .onConflictDoUpdate({
        target: t.email,
        set: {
          failures: nextCount,
          firstFailedAt: sql`case when ${reset} then ${nowTs} else ${t.firstFailedAt} end`,
          lastFailedAt: now,
          lockedUntil: sql`case when (${nextCount}) >= ${policy.threshold}::int then ${lockedUntil} else null end`,
        },
        setWhere: sql`${t.lockedUntil} is null or ${t.lockedUntil} <= ${nowTs}`,
      })
      .returning();
    return row;
  }

  async clear(email: string): Promise<void> {
    await this.db.delete(signInFailures).where(eq(signInFailures.email, email));
  }

  /** Maintenance: rows with no attempt since `olderThan` carry no live window or lock. */
  async deleteStale(olderThan: Date): Promise<number> {
    // returning() + length counts the same way on pg and on PGlite (tests); rowCount does not.
    const rows = await this.db
      .delete(signInFailures)
      .where(lt(signInFailures.lastFailedAt, olderThan))
      .returning({ email: signInFailures.email });
    return rows.length;
  }
}
