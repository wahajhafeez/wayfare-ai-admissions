import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type Source,
  type SourceInput,
  type SourceRef,
  type SourceStatus,
  type VerificationLog,
  type VerifySourceInput,
} from '@wayfare/shared';
import { AppException } from '../../common/http/app.exception.js';
import type { RequestMeta } from '../../common/http/request-meta.js';
import { isUniqueViolation } from '../../database/pg-errors.js';
import { AuditService } from '../audit/audit.service.js';
import { toSource, toSourceRef, toSourceValues } from './sources.mapper.js';
import { SourcesRepository, type Tx } from './sources.repository.js';
import { VerificationLogsService } from './verification-logs.service.js';

export interface Actor {
  userId: string;
  meta: RequestMeta;
}

/** A field error in the API envelope, so admin forms can highlight the field. */
export const fieldError = (field: string, message: string) =>
  new AppException(
    HttpStatus.BAD_REQUEST,
    ERROR_CODES.VALIDATION_FAILED,
    message,
    [{ path: [field], message }],
  );

/**
 * Owns the `sources` table. Other modules cite sources only through this service: they validate a
 * `sourceId` with `assertCitable` and embed freshness with `refsByIds`.
 */
@Injectable()
export class SourcesService {
  constructor(
    private readonly repo: SourcesRepository,
    private readonly audit: AuditService,
    private readonly logs: VerificationLogsService,
  ) {}

  async list(query: {
    cursor?: string | undefined;
    limit: number;
    status?: SourceStatus | undefined;
    stale?: 'true' | 'false' | undefined;
  }): Promise<{ data: Source[]; nextCursor: string | null }> {
    const now = new Date();
    const rows = await this.repo.list({
      cursor: query.cursor,
      limit: query.limit,
      status: query.status,
      stale: query.stale === undefined ? undefined : query.stale === 'true',
      now,
    });
    const page = rows.slice(0, query.limit);
    return {
      data: page.map((r) => toSource(r, now)),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async get(id: string): Promise<Source> {
    const row = await this.repo.findById(id);
    if (!row) throw notFound();
    return toSource(row, new Date());
  }

  async create(input: SourceInput, actor: Actor): Promise<Source> {
    const row = await this.repo
      .transaction(async (tx) => {
        const created = await this.repo.insert(
          toSourceValues(input, actor.userId),
          tx,
        );
        await this.logs.record(
          {
            sourceId: created.id,
            entityType: 'source',
            entityId: created.id,
            action: 'created',
            newValue: created,
            actor: { type: 'user', userId: actor.userId },
          },
          tx,
        );
        await this.record('source.created', created.id, actor, {}, tx);
        return created;
      })
      .catch(rethrowDuplicate);
    return toSource(row, new Date());
  }

  /** Editing a source is a manual re-check: dates and status come from the admin. */
  async update(id: string, input: SourceInput, actor: Actor): Promise<Source> {
    const row = await this.repo
      .transaction(async (tx) => {
        const before = await this.repo.findById(id, tx);
        if (!before) return undefined;
        const values = toSourceValues(input, actor.userId);
        const updated = await this.repo.update(
          id,
          // A new link needs a fresh baseline for change detection.
          before.sourceUrl === values.sourceUrl
            ? values
            : { ...values, contentHash: null },
          tx,
        );
        if (!updated) return undefined;
        await this.logs.record(
          {
            sourceId: id,
            entityType: 'source',
            entityId: id,
            action:
              updated.status === 'retired' && before.status !== 'retired'
                ? 'retired'
                : 'updated',
            previousValue: before,
            newValue: updated,
            actor: { type: 'user', userId: actor.userId },
          },
          tx,
        );
        await this.record(
          'source.updated',
          id,
          actor,
          { status: updated.status },
          tx,
        );
        return updated;
      })
      .catch(rethrowDuplicate);
    if (!row) throw notFound();
    return toSource(row, new Date());
  }

  /**
   * An admin re-checked the page by hand and it still supports every fact citing it. Resets the
   * status to active, clears failures and the content hash (the next automatic check records a
   * fresh baseline), and moves the re-verification date.
   */
  async verify(
    id: string,
    input: VerifySourceInput,
    actor: Actor,
  ): Promise<Source> {
    const row = await this.repo.transaction(async (tx) => {
      const before = await this.repo.findById(id, tx);
      if (!before) return undefined;
      if (before.status === 'retired') {
        throw new AppException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ERROR_CODES.CONFLICT,
          'This source is retired. Edit it to make it active again first.',
        );
      }
      const now = new Date();
      const updated = await this.repo.patch(
        id,
        {
          status: 'active',
          lastVerifiedAt: now,
          nextVerificationDue: new Date(
            `${input.nextVerificationDue}T00:00:00.000Z`,
          ),
          contentHash: null,
          checkFailures: 0,
          verifiedByUserId: actor.userId,
        },
        tx,
      );
      if (!updated) return undefined;
      await this.logs.record(
        {
          sourceId: id,
          entityType: 'source',
          entityId: id,
          action: 'verified',
          previousValue: {
            status: before.status,
            nextVerificationDue: before.nextVerificationDue,
          },
          newValue: {
            status: updated.status,
            nextVerificationDue: updated.nextVerificationDue,
          },
          actor: { type: 'user', userId: actor.userId },
          note: input.note ?? null,
        },
        tx,
      );
      await this.record('source.verified', id, actor, {}, tx);
      return updated;
    });
    if (!row) throw notFound();
    return toSource(row, new Date());
  }

  /** Sources an admin must look at, for the verification queue. */
  async needingAttention(limit = 100): Promise<{
    changed: Source[];
    unreachable: Source[];
    due: Source[];
  }> {
    const now = new Date();
    const [changed, unreachable, due] = await Promise.all([
      this.repo.listByStatus('change_detected', limit),
      this.repo.listByStatus('unreachable', limit),
      this.repo.listActiveDueBefore(now, limit),
    ]);
    const map = (rows: typeof changed) => rows.map((r) => toSource(r, now));
    return {
      changed: map(changed),
      unreachable: map(unreachable),
      due: map(due),
    };
  }

  history(id: string): Promise<VerificationLog[]> {
    return this.logs.forSource(id);
  }

  /** Throws a `sourceId` field error unless the source exists and isn't retired. */
  async assertCitable(sourceId: string): Promise<void> {
    const row = await this.repo.findById(sourceId);
    if (!row) throw fieldError('sourceId', 'That source doesn’t exist');
    if (row.status === 'retired') {
      throw fieldError(
        'sourceId',
        'That source is retired — choose a current one',
      );
    }
  }

  async refsByIds(ids: readonly string[]): Promise<Map<string, SourceRef>> {
    const now = new Date();
    const rows = await this.repo.findByIds(ids);
    return new Map(rows.map((r) => [r.id, toSourceRef(r, now)]));
  }

  private record(
    action: string,
    entityId: string,
    actor: Actor,
    metadata: Record<string, unknown>,
    tx: Tx,
  ) {
    return this.audit.record(
      {
        action,
        actorUserId: actor.userId,
        entityType: 'source',
        entityId,
        metadata,
        ip: actor.meta.ip,
        requestId: actor.meta.requestId,
      },
      tx,
    );
  }
}

const notFound = () =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ERROR_CODES.NOT_FOUND,
    'Source not found',
  );

function rethrowDuplicate(error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new AppException(
      HttpStatus.CONFLICT,
      ERROR_CODES.CONFLICT,
      'A source with this link already exists — cite that one',
      [{ path: ['url'], message: 'A source with this link already exists' }],
    );
  }
  throw error;
}
