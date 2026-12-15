import {
  isSourceStale,
  type Source,
  type SourceInput,
  type SourceRef,
} from '@wayfare/shared';
import type { SourceRow } from '../../database/schema/index.js';
import type { SourceValues } from './sources.repository.js';

export function toSource(row: SourceRow, now: Date): Source {
  return {
    id: row.id,
    url: row.sourceUrl,
    type: row.sourceType,
    publisher: row.publisher,
    title: row.title,
    confidence: row.confidence,
    status: row.status,
    lastVerifiedAt: row.lastVerifiedAt.toISOString(),
    nextVerificationDue: row.nextVerificationDue.toISOString(),
    effectiveDate: row.effectiveDate,
    isStale: isSourceStale(row, now),
    // Conflict tracking (fact_conflicts) arrives with T6; nothing can be flagged before then.
    hasConflict: false,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toSourceRef(row: SourceRow, now: Date): SourceRef {
  const s = toSource(row, now);
  return {
    id: s.id,
    url: s.url,
    title: s.title,
    type: s.type,
    confidence: s.confidence,
    status: s.status,
    lastVerifiedAt: s.lastVerifiedAt,
    nextVerificationDue: s.nextVerificationDue,
    isStale: s.isStale,
    hasConflict: s.hasConflict,
  };
}

/** Dates are days (YYYY-MM-DD); stored as midnight UTC. */
const startOfDayUtc = (day: string) => new Date(`${day}T00:00:00.000Z`);

export function toSourceValues(
  input: SourceInput,
  verifiedByUserId: string,
): SourceValues {
  return {
    sourceUrl: input.url,
    sourceType: input.type,
    publisher: input.publisher,
    title: input.title,
    confidence: input.confidence,
    status: input.status ?? 'active',
    lastVerifiedAt: startOfDayUtc(input.lastVerifiedOn),
    nextVerificationDue: startOfDayUtc(input.nextVerificationDue),
    effectiveDate: input.effectiveDate ?? null,
    verifiedByUserId,
  };
}
