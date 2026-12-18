import type { ReactNode } from 'react';

const TONES = {
  ok: 'bg-status-ok-bg text-status-ok-fg',
  progress: 'bg-status-progress-bg text-status-progress-fg',
  attention: 'bg-status-attention-bg text-status-attention-fg',
} as const;

/** On track / In progress / Needs attention (PDF §9). */
export function StatusTag({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}
