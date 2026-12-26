import type { Completeness, DegreeLevel } from '@wayfare/shared';
import { ProgressBar } from '@/components/ui/progress-bar';
import { StatusTag } from '@/components/ui/status-tag';
import Link from 'next/link';
import { COMPLETENESS_HREF, completenessLabel } from '../labels';

export function CompletenessCard({
  completeness,
  targetDegreeLevel,
}: {
  completeness: Completeness;
  targetDegreeLevel: DegreeLevel | null;
}) {
  const missing = completeness.items.filter((i) => !i.done);
  return (
    <section aria-labelledby="completeness-heading" className="rounded-xl border border-line bg-surface-strong p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="completeness-heading" className="font-display text-xl text-ink">
          Profile completeness
        </h2>
        <span className="font-mono text-sm text-ink">{completeness.percent}%</span>
      </div>
      <div className="mt-3">
        <ProgressBar value={completeness.percent} label="Profile completeness" />
      </div>
      <p className="mt-3 text-sm text-ink/70">
        This shows how much of your profile is filled in — not your chances of admission.
      </p>
      <ul className="mt-4 flex flex-col gap-2">
        {completeness.items.map((item) => (
          <li key={item.key} className="flex items-center justify-between gap-3 text-sm">
            {item.done ? (
              <span className="text-ink">{completenessLabel(item.key, targetDegreeLevel)}</span>
            ) : (
              <Link href={COMPLETENESS_HREF[item.key]} className="text-teal underline-offset-4 hover:underline">
                {completenessLabel(item.key, targetDegreeLevel)}
              </Link>
            )}
            <StatusTag tone={item.done ? 'ok' : 'progress'}>{item.done ? 'Done' : 'To do'}</StatusTag>
          </li>
        ))}
      </ul>
      {missing.length === 0 && (
        <p className="mt-4 text-sm text-status-ok-fg">
          Everything on this checklist is done.
        </p>
      )}
    </section>
  );
}
