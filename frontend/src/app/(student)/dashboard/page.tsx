import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ProgressBar } from '@/components/ui/progress-bar';
import { JourneyStepper } from '@/features/journey/components/journey-stepper';
import { getJourney } from '@/features/journey/data';
import { currentStep } from '@/features/journey/journey';
import { COMPLETENESS_HREF, completenessLabel } from '@/features/profile/labels';
import { requireRole, requireUser } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Home' };

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      {/* Reads the session, so it streams in behind a boundary (cacheComponents). */}
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <p className="sr-only" role="status">
        Loading your dashboard…
      </p>
      <div className="h-36 animate-pulse rounded-xl bg-surface-strong motion-reduce:animate-none" />
      <div className="h-24 animate-pulse rounded-xl bg-paper-deep motion-reduce:animate-none" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-paper-deep motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

const card = 'rounded-xl border border-line bg-surface-strong p-5';

async function Dashboard() {
  const user = await requireUser();
  if (user.role === 'platform_admin') redirect('/admin');
  await requireRole('student'); // other roles have no student journey
  const firstName = user.fullName.split(/\s+/)[0] ?? user.fullName;
  const { steps, profile, matches, roadmap } = await getJourney();
  const now = currentStep(steps);
  const done = steps.filter((s) => s.state === 'done').length;

  const tasks = roadmap.roadmap?.tasks ?? [];
  const openTasks = tasks.filter((t) => t.status !== 'done');
  const atRisk = openTasks.filter((t) => t.atRisk);
  const shortlisted = matches.matches.filter((m) => m.shortlisted).length;
  const missing = profile.completeness.items.filter((i) => !i.done);

  // What needs the student, most pressing first. Each line links to where it is fixed.
  const needs: { key: string; text: string; href: string; urgent: boolean }[] = [];
  if (roadmap.roadmap?.isOutdated)
    needs.push({ key: 'outdated', text: 'Something changed after you built your roadmap. Rebuild it.', href: '/roadmap', urgent: true });
  for (const t of atRisk.slice(0, 3))
    needs.push({ key: t.id, text: `${t.title}${t.dueOn ? ` (due ${t.dueOn})` : ''} is at risk of missing a deadline.`, href: '/tasks', urgent: true });
  for (const m of missing.slice(0, 3))
    needs.push({
      key: m.key,
      text: `Add: ${completenessLabel(m.key, profile.profile.targetDegreeLevel)}`,
      href: COMPLETENESS_HREF[m.key],
      urgent: false,
    });

  return (
    <>
      <section className="relative overflow-hidden rounded-xl border border-line bg-surface-strong p-6 sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full bg-[radial-gradient(circle,var(--teal-tint),transparent_70%)]"
        />
        <p className="font-mono text-xs uppercase tracking-wide text-brass">
          {done} of {steps.length} steps done
        </p>
        <h1 className="mt-1 font-display text-3xl text-ink">Welcome, {firstName}</h1>
        {now ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-md text-ink-soft">
              Next: <span className="font-medium text-ink">{now.title}</span>. {now.hint}.
            </p>
            <Link
              href={now.href}
              className="rounded-lg bg-teal px-5 py-2.5 text-sm font-medium text-on-teal transition hover:bg-teal-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
            >
              {now.cta} →
            </Link>
          </div>
        ) : (
          <p className="mt-4 text-ink-soft">Every step is done. Keep an eye on your tasks and deadlines.</p>
        )}
      </section>

      <section className={card} aria-labelledby="journey-title">
        <h2 id="journey-title" className="sr-only">
          Your journey
        </h2>
        <JourneyStepper steps={steps} />
      </section>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="At a glance">
        <Link href="/profile" className={`${card} transition hover:border-teal/50 hover:shadow-sm`}>
          <p className="font-mono text-xs uppercase tracking-wide text-brass">Profile</p>
          <p className="mt-1 font-display text-2xl text-ink">{profile.completeness.percent}% filled in</p>
          <div className="mt-3">
            <ProgressBar value={profile.completeness.percent} label="Profile completeness" />
          </div>
          <p className="mt-2 text-xs text-ink-soft">How much is filled in, not your chances.</p>
        </Link>
        <Link href="/matches" className={`${card} transition hover:border-teal/50 hover:shadow-sm`}>
          <p className="font-mono text-xs uppercase tracking-wide text-brass">Programs</p>
          <p className="mt-1 font-display text-2xl text-ink">{shortlisted} on your list</p>
          <p className="mt-3 text-sm text-ink/70">
            {matches.profileReady
              ? `${matches.matches.length} verified ${matches.matches.length === 1 ? 'program' : 'programs'} checked against your profile`
              : 'Finish your profile to see programs'}
          </p>
        </Link>
        <Link href="/tasks" className={`${card} transition hover:border-teal/50 hover:shadow-sm`}>
          <p className="font-mono text-xs uppercase tracking-wide text-brass">Tasks</p>
          <p className="mt-1 font-display text-2xl text-ink">{tasks.length > 0 ? `${openTasks.length} to do` : 'Not started'}</p>
          <p className={`mt-3 text-sm ${atRisk.length > 0 ? 'font-medium text-status-attention-fg' : 'text-ink/70'}`}>
            {tasks.length === 0
              ? 'Tasks appear once your roadmap is built'
              : atRisk.length > 0
                ? `${atRisk.length} at risk of missing a deadline`
                : 'Nothing at risk right now'}
          </p>
        </Link>
      </section>

      <section className={card} aria-labelledby="needs-title">
        <h2 id="needs-title" className="font-display text-xl text-ink">
          What needs you
        </h2>
        {needs.length === 0 ? (
          <p className="mt-2 text-sm text-ink/70">Nothing right now. You’re up to date.</p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {needs.map((n) => (
              <li key={n.key}>
                <Link href={n.href} className="flex items-center justify-between gap-3 py-2.5 text-sm text-ink transition hover:text-teal">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className={`size-2 shrink-0 rounded-full ${n.urgent ? 'bg-rust' : 'bg-brass'}`} />
                    {n.text}
                  </span>
                  <span aria-hidden className="text-ink/40">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
