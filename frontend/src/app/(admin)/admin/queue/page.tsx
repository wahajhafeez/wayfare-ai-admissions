import type { Source } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AdminSection } from '@/features/catalog/components/admin-section';
import { ConflictCard, VerifySourceForm } from '@/features/catalog/components/verification';
import { getVerificationQueue } from '@/features/catalog/data';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Verification queue · Admin' };

export default function QueuePage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-ink">Verification queue</h1>
        <p className="text-ink/80">
          Everything here is shown to students as stale or conflicting until you deal with it. Open the page, check the
          facts that cite it, fix any fact that changed, then mark the source re-verified.
        </p>
      </header>
      <Suspense fallback={<p className="text-ink/60">Loading the queue…</p>}>
        <Queue />
      </Suspense>
    </main>
  );
}

async function Queue() {
  await requireRole('platform_admin');
  const q = await getVerificationQueue();
  const empty = !q.changed.length && !q.unreachable.length && !q.due.length && !q.conflicts.length;
  if (empty) {
    return <p className="rounded-xl border border-line bg-surface-strong p-5 text-ink">Nothing needs you right now.</p>;
  }
  return (
    <>
      {q.conflicts.length > 0 && (
        <AdminSection title={`Conflicts (${q.conflicts.length})`}>
          {q.conflicts.map((c) => (
            <ConflictCard key={c.id} conflict={c} />
          ))}
        </AdminSection>
      )}
      <SourceList
        title="Pages that changed"
        hint="The automatic check saw new content. Facts citing these pages were not changed; their programs are marked “needs re-verification”."
        sources={q.changed}
      />
      <SourceList
        title="Pages the checker can’t reach"
        hint="Repeated errors, or robots.txt asks crawlers to stay away. Check these by hand."
        sources={q.unreachable}
      />
      <SourceList title="Due or overdue" hint="Past their re-verification date." sources={q.due} />
    </>
  );
}

function SourceList({ title, hint, sources }: { title: string; hint: string; sources: Source[] }) {
  if (sources.length === 0) return null;
  return (
    <AdminSection title={`${title} (${sources.length})`}>
      <p className="text-sm text-ink/70">{hint}</p>
      <ul className="flex flex-col divide-y divide-line">
        {sources.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link href={`/admin/sources/${s.id}`} className="font-medium text-ink hover:text-teal">
                {s.title}
              </Link>
              <span className="font-mono text-xs text-ink/60">due {s.nextVerificationDue.slice(0, 10)}</span>
            </div>
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="truncate text-sm text-teal hover:underline" title={s.url}>
              {s.url}
            </a>
            <details>
              <summary className="cursor-pointer text-sm text-teal">I checked it — mark re-verified</summary>
              <div className="mt-3">
                <VerifySourceForm sourceId={s.id} compact />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </AdminSection>
  );
}
