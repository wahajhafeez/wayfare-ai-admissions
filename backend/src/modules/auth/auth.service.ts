import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type AuthSessionResponse,
  type PublicUser,
  type SignInRequest,
  type SignUpRequest,
} from '@wayfare/shared';
import { ENV, type Env } from '../../config/env.js';
import { DB, type Database } from '../../database/database.module.js';
import { isUniqueViolation } from '../../database/pg-errors.js';
import type { UserRow } from '../../database/schema/index.js';
import { AppException } from '../../common/http/app.exception.js';
import type { RequestMeta } from '../../common/http/request-meta.js';
import type { AuthContext } from '../../common/types/auth-context.js';
import { AuditService } from '../audit/audit.service.js';
import { toPublicUser } from './auth.mapper.js';
import { PasswordService } from './password.service.js';
import {
  generateSessionToken,
  hashSessionToken,
  sessionExpiry,
} from './session-token.js';
import { SessionsRepository } from './sessions.repository.js';
import { SignInFailuresRepository } from './sign-in-failures.repository.js';
import { UsersRepository } from './users.repository.js';

/**
 * Lockout policy (security item "(S) No account lockout", 2026-12-26). Counted per normalized
 * email, known or not, so the response never says whether an account exists: the 10th attempt
 * within 15 minutes of the first, with no success in between, locks that email for 15 minutes.
 * Each attempt is reserved in the database BEFORE the password is checked, so a parallel burst
 * cannot try more than 10 passwords per window; a correct password during the lock is refused too;
 * a successful sign-in clears the counter. The lock answers 429 with Retry-After (the same shape
 * as the per-address throttle), never a different 401. Trade-offs, accepted: someone who knows a
 * victim's email can keep it locked for 15 minutes at a time, and "no lock after 10 attempts" tells
 * an observer that someone signed in between — sign-up's 409 already reveals existence (D6). The
 * per-address throttle on sign-in and the audit trail ("auth.locked") are the mitigation.
 */
export const LOCKOUT = {
  threshold: 10,
  windowMs: 15 * 60_000,
  lockMs: 15 * 60_000,
} as const;

const invalidCredentials = () =>
  new AppException(
    HttpStatus.UNAUTHORIZED,
    ERROR_CODES.INVALID_CREDENTIALS,
    'Email or password is incorrect',
  );

/** Same code and shape as the throttle, so a client treats both the same way. */
const lockedOut = (until: Date, now: Date) => {
  const minutes = Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60_000));
  return new AppException(
    HttpStatus.TOO_MANY_REQUESTS,
    ERROR_CODES.RATE_LIMITED,
    `Too many sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    { retryAfterSeconds: Math.ceil((until.getTime() - now.getTime()) / 1000) },
  );
};

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly failures: SignInFailuresRepository,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  async signUp(
    input: SignUpRequest,
    meta: RequestMeta,
  ): Promise<AuthSessionResponse> {
    if (await this.users.findActiveByEmail(input.email))
      throw this.emailTaken();
    const passwordHash = await this.passwords.hash(input.password);

    try {
      return await this.db.transaction(async (tx) => {
        const user = await this.users.insert(
          { email: input.email, fullName: input.fullName, passwordHash },
          tx,
        );
        const session = await this.issueSession(user, meta, tx);
        await this.audit.record(
          {
            action: 'auth.sign_up',
            actorUserId: user.id,
            entityType: 'user',
            entityId: user.id,
            ...meta,
          },
          tx,
        );
        return session;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw this.emailTaken(); // lost a race with a parallel sign-up
      throw error;
    }
  }

  async signIn(
    input: SignInRequest,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<AuthSessionResponse> {
    const attempt = await this.reserveAttempt(input.email, now);

    const user = await this.users.findActiveByEmail(input.email);
    const ok = user
      ? await this.passwords.verify(user.passwordHash, input.password)
      : await this.passwords.verifyAgainstDummy(input.password);

    if (!user || !ok) {
      // The reservation set the lock when this was the threshold-th attempt of the window.
      const lockedUntil =
        attempt.lockedUntil && attempt.lockedUntil > now ? attempt.lockedUntil : null;
      await this.audit.record({
        action: lockedUntil ? 'auth.locked' : 'auth.sign_in_failed',
        entityType: user ? 'user' : null,
        entityId: user?.id ?? null,
        metadata: {
          reason: user ? 'bad_password' : 'unknown_email',
          failures: attempt.failures,
          ...(lockedUntil ? { lockedUntil: lockedUntil.toISOString() } : {}),
        },
        ip: meta.ip,
        requestId: meta.requestId,
      });
      if (lockedUntil) throw lockedOut(lockedUntil, now);
      throw invalidCredentials();
    }

    await this.failures.clear(input.email);
    await this.sessions.deleteExpiredForUser(user.id, now);
    const session = await this.issueSession(user, meta);
    await this.audit.record({
      action: 'auth.sign_in',
      actorUserId: user.id,
      entityType: 'user',
      entityId: user.id,
      ip: meta.ip,
      requestId: meta.requestId,
    });
    return session;
  }

  /** One reserved attempt, or 429 while the email is locked. */
  private async reserveAttempt(email: string, now: Date) {
    const first = await this.failures.reserveAttempt(email, now, LOCKOUT);
    if (first) return first;
    const current = await this.failures.find(email);
    if (current?.lockedUntil && current.lockedUntil > now) throw lockedOut(current.lockedUntil, now);
    // A concurrent success cleared the row between the two statements: one more try.
    const second = await this.failures.reserveAttempt(email, now, LOCKOUT);
    if (second) return second;
    throw lockedOut(new Date(now.getTime() + LOCKOUT.lockMs), now);
  }

  async signOut(auth: AuthContext, meta: RequestMeta): Promise<void> {
    await this.sessions.deleteById(auth.sessionId);
    await this.audit.record({
      action: 'auth.sign_out',
      actorUserId: auth.userId,
      entityType: 'session',
      entityId: auth.sessionId,
      ip: meta.ip,
      requestId: meta.requestId,
    });
  }

  async me(auth: AuthContext): Promise<PublicUser> {
    const user = await this.users.findActiveById(auth.userId);
    if (!user) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHENTICATED,
        'Not signed in',
      );
    }
    return toPublicUser(user);
  }

  /** Maintenance job: expired sessions are useless; remove them so the table stays small. */
  purgeExpiredSessions(now = new Date()): Promise<number> {
    return this.sessions.deleteExpired(now);
  }

  /** Maintenance job: counters idle for an hour hold no live window or lock (both are 15 min). */
  purgeStaleSignInFailures(now = new Date()): Promise<number> {
    return this.failures.deleteStale(new Date(now.getTime() - 3_600_000));
  }

  /** Used by SessionGuard on every authenticated request. */
  async authenticate(token: string): Promise<AuthContext | null> {
    const session = await this.sessions.findActiveByTokenHash(
      hashSessionToken(token),
      new Date(),
    );
    return session ?? null;
  }

  private async issueSession(
    user: UserRow,
    meta: RequestMeta,
    tx?: Pick<Database, 'insert'>,
  ): Promise<AuthSessionResponse> {
    const token = generateSessionToken();
    const expiresAt = sessionExpiry(new Date(), this.env.SESSION_TTL_DAYS);
    await this.sessions.insert(
      {
        userId: user.id,
        tokenHash: hashSessionToken(token),
        expiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
      tx,
    );
    return {
      user: toPublicUser(user),
      session: { token, expiresAt: expiresAt.toISOString() },
    };
  }

  private emailTaken() {
    return new AppException(
      HttpStatus.CONFLICT,
      ERROR_CODES.EMAIL_TAKEN,
      'An account with this email already exists',
    );
  }
}
