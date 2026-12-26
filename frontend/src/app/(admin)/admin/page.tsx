import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { getVerificationQueue, listPrograms, listUniversities } from '@/features/catalog/data';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Admin' };

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10">
      <Suspense fallback={<p className="text-ink/60">Loading…</p>}>
        <AdminHome />
      </Suspense>
    </main>
  );
}

async function AdminHome() {
  await requireRole('platform_admin'); // students get a 404, not a hint that this page exists
  const [queue, programs, universities] = await Promise.all([
    getVerificationQueue(),
    listPrograms({ status: 'active' }),
    listUniversities(),
  ]);
  const waiting = queue.changed.length + queue.unreachable.length + queue.due.length + queue.conflicts.length;
  const cards = [
    { href: '/admin/queue', label: 'Waiting for verification', value: waiting, urgent: waiting > 0 },
    { href: '/admin/universities', label: 'Universities', value: universities.data.length, urgent: false },
    { href: '/admin/programs', label: 'Active programs', value: programs.data.length, urgent: false },
  ];
  return (
    <>
      <h1 className="font-display text-3xl text-ink">Admin</h1>
      <p className="text-ink/80">
        The catalog for Germany and the Netherlands. Every program, requirement and deadline must cite an official
        source you checked yourself. Nothing is deleted: wrong entries are retired.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="rounded-xl border border-line bg-surface-strong p-4 hover:border-teal">
            <p className="font-mono text-xs uppercase tracking-wide text-brass">{c.label}</p>
            <p className={`mt-1 font-display text-3xl ${c.urgent ? 'text-status-attention-fg' : 'text-ink'}`}>
              {c.value}
              {c.value === 100 ? '+' : ''}
            </p>
          </Link>
        ))}
      </div>
      <section className="rounded-xl border border-line bg-surface-strong p-5">
        <p className="font-mono text-xs uppercase tracking-wide text-brass">How freshness works</p>
        <p className="mt-2 text-ink">
          Every 6 hours the worker re-checks sources that are due. An unchanged page moves its date forward; a changed
          page is flagged and its programs are marked “needs re-verification” — facts are never edited automatically.
          Conflicts between sources are flagged by you and resolved with a note.
        </p>
      </section>
    </>
  );
}
