import { Inject, Injectable } from '@nestjs/common';
import { MAX_CHECK_FAILURES, REVERIFY_LOOKAHEAD_DAYS } from '@wayfare/shared';
import type { SourceRow } from '../../database/schema/index.js';
import { PAGE_FETCHER, type PageFetcher } from './page-fetcher.js';
import { SourcesRepository } from './sources.repository.js';
import { VerificationLogsService } from './verification-logs.service.js';

const DAY_MS = 86_400_000;

/** A temporary failure (timeout, 429, 5xx) on a try that will be retried by the queue. */
export class TransientCheckError extends Error {}

export interface CheckOutcome {
  /** The page's content changed since the last baseline: facts citing it need an admin. */
  changed: boolean;
}

/**
 * Automatic re-verification of one source (knowledge-verification skill):
 * unchanged page → move the dates forward; changed page → flag `change_detected` and leave every
 * fact untouched for an admin; repeated failures or robots.txt → `unreachable`. Never edits facts.
 */
@Injectable()
export class SourceCheckService {
  constructor(
    private readonly repo: SourcesRepository,
    private readonly logs: VerificationLogsService,
    @Inject(PAGE_FETCHER) private readonly fetcher: PageFetcher,
  ) {}

  /**
   * Active sources for the scanner to enqueue: those due within the look-ahead window, and those
   * that still have no baseline. The baseline must be taken right after an admin verified the page
   * (see SourcesService.requestBaseline); the scan is the safety net when that enqueue was lost.
   */
  async dueSourceIds(now = new Date(), limit = 200): Promise<string[]> {
    const until = new Date(now.getTime() + REVERIFY_LOOKAHEAD_DAYS * DAY_MS);
    const [due, noBaseline] = await Promise.all([
      this.repo.listActiveDueBefore(until, limit),
      this.repo.listActiveWithoutBaseline(limit),
    ]);
    return [...new Set([...noBaseline, ...due].map((s) => s.id))];
  }

  async recheck(
    sourceId: string,
    context: { isLastAttempt: boolean },
    now = new Date(),
  ): Promise<CheckOutcome> {
    const source = await this.repo.findById(sourceId);
    // A retry after the change was recorded but before the programs were flagged (the job's second
    // step): report the change again so that step runs. Flagging programs is idempotent.
    if (source?.status === 'change_detected') return { changed: true };
    // Only active sources are checked; flagged ones wait for an admin.
    if (!source || source.status !== 'active') return { changed: false };

    const result = await this.fetcher.fetchHash(source.sourceUrl);
    if (!result.ok) {
      if (result.transient && !context.isLastAttempt) {
        throw new TransientCheckError(
          `Temporary failure (${result.reason} ${result.status ?? ''})`,
        );
      }
      await this.recordFailure(source, result.reason, result.status, now);
      return { changed: false };
    }

    const job = { type: 'job' } as const;
    await this.repo.transaction(async (tx) => {
      if (!source.contentHash) {
        await this.repo.patch(
          source.id,
          {
            contentHash: result.contentHash,
            lastCheckedAt: now,
            checkFailures: 0,
          },
          tx,
        );
        await this.logs.record(
          {
            sourceId: source.id,
            entityType: 'source',
            entityId: source.id,
            action: 'baseline_recorded',
            newValue: { contentHash: result.contentHash },
            actor: job,
            note: 'Page content recorded for later comparison.',
          },
          tx,
        );
        return;
      }

      if (source.contentHash === result.contentHash) {
        // Keep the window the admin chose (e.g. 14 days for a deadline page), at least one day.
        const window = Math.max(
          DAY_MS,
          source.nextVerificationDue.getTime() -
            source.lastVerifiedAt.getTime(),
        );
        const nextDue = new Date(now.getTime() + window);
        await this.repo.patch(
          source.id,
          {
            lastVerifiedAt: now,
            nextVerificationDue: nextDue,
            lastCheckedAt: now,
            checkFailures: 0,
          },
          tx,
        );
        await this.logs.record(
          {
            sourceId: source.id,
            entityType: 'source',
            entityId: source.id,
            action: 'verified',
            previousValue: { nextVerificationDue: source.nextVerificationDue },
            newValue: { nextVerificationDue: nextDue },
            actor: job,
            note: 'Page unchanged since the last check.',
          },
          tx,
        );
        return;
      }

      // Changed: flag it and keep the old hash and dates until an admin re-verifies by hand.
      await this.repo.patch(
        source.id,
        { status: 'change_detected', lastCheckedAt: now, checkFailures: 0 },
        tx,
      );
      await this.logs.record(
        {
          sourceId: source.id,
          entityType: 'source',
          entityId: source.id,
          action: 'change_detected',
          previousValue: { contentHash: source.contentHash },
          newValue: { contentHash: result.contentHash },
          actor: job,
          note: 'The page changed. Facts citing it are unchanged and need an admin to re-check them.',
        },
        tx,
      );
    });
    return {
      changed:
        source.contentHash !== null &&
        source.contentHash !== result.contentHash,
    };
  }

  private async recordFailure(
    source: SourceRow,
    reason: string,
    status: number | undefined,
    now: Date,
  ): Promise<void> {
    const failures = source.checkFailures + 1;
    // robots.txt is a "please don't", not a hiccup: stop checking automatically straight away.
    const unreachable = reason === 'robots' || failures >= MAX_CHECK_FAILURES;
    const note =
      reason === 'robots'
        ? 'robots.txt asks crawlers not to fetch this page — re-verify it by hand.'
        : `Automatic check failed (${reason}${status ? ` ${status}` : ''}), attempt ${failures} of ${MAX_CHECK_FAILURES}.`;
    await this.repo.transaction(async (tx) => {
      await this.repo.patch(
        source.id,
        {
          lastCheckedAt: now,
          checkFailures: failures,
          ...(unreachable ? { status: 'unreachable' as const } : {}),
        },
        tx,
      );
      await this.logs.record(
        {
          sourceId: source.id,
          entityType: 'source',
          entityId: source.id,
          action: unreachable ? 'unreachable' : 'check_failed',
          actor: { type: 'job' },
          note,
        },
        tx,
      );
    });
  }
}
