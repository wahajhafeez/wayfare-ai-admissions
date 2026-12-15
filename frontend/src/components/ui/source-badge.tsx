import { CONFLICT_MESSAGE, type SourceRef } from '@wayfare/shared';

const day = (iso: string) => iso.slice(0, 10);

/**
 * Every fact shows where it came from and how fresh it is (product rule #2). Stale sources are
 * labelled stale; conflicts use the exact product wording.
 */
export function SourceBadge({ source }: { source: SourceRef }) {
  return (
    <div className="flex flex-col gap-1 text-xs">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink/70">
        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="max-w-full truncate font-medium text-teal underline-offset-4 hover:underline"
          title={source.url}
        >
          {source.title}
        </a>
        <span className="font-mono">verified {day(source.lastVerifiedAt)}</span>
        <span className="font-mono">· {source.confidence} confidence</span>
      </p>
      {source.isStale && (
        <p className="font-medium text-status-attention-fg">
          {source.status === 'active'
            ? `Stale — re-verification was due ${day(source.nextVerificationDue)}. Verify before relying on this.`
            : `Source ${source.status.replace('_', ' ')} — verify before relying on this.`}
        </p>
      )}
      {source.hasConflict && (
        <p className="font-medium text-status-attention-fg">{CONFLICT_MESSAGE}</p>
      )}
    </div>
  );
}
