import type { ReactNode } from 'react';

const TONES = {
  ok: 'bg-status-ok-bg text-status-ok-fg',
  progress: 'bg-status-progress-bg text-status-progress-fg',
  attention: 'bg-status-attention-bg text-status-attention-fg',
  uncertain: 'bg-status-uncertain-bg text-status-uncertain-fg',
  plain: 'border border-line-strong text-ink-soft',
} as const;

export type StatusTone = keyof typeof TONES;

/** On track / In progress / Needs attention / Uncertain / neutral label. */
export function StatusTag({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}
