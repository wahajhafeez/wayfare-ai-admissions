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
import { UsersRepository } from './users.repository.js';

const invalidCredentials = () =>
  new AppException(
    HttpStatus.UNAUTHORIZED,
    ERROR_CODES.INVALID_CREDENTIALS,
    'Email or password is incorrect',
  );

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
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
  ): Promise<AuthSessionResponse> {
    const user = await this.users.findActiveByEmail(input.email);
    const ok = user
      ? await this.passwords.verify(user.passwordHash, input.password)
      : await this.passwords.verifyAgainstDummy(input.password);

    if (!user || !ok) {
      await this.audit.record({
        action: 'auth.sign_in_failed',
        entityType: user ? 'user' : null,
        entityId: user?.id ?? null,
        metadata: { reason: user ? 'bad_password' : 'unknown_email' },
        ip: meta.ip,
        requestId: meta.requestId,
      });
      throw invalidCredentials();
    }

    await this.sessions.deleteExpiredForUser(user.id, new Date());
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
