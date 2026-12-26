import { MATCH_BUCKETS, MATCH_DISCLAIMER, PROGRAM_RECHECK_NOTICE, SEVERAL_DEADLINES_NOTICE } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusTag } from '@/components/ui/status-tag';
import { ShortlistButton } from '@/features/matching/components/shortlist-button';
import { getMatches } from '@/features/matching/data';
import { BUCKET_LABELS } from '@/features/matching/labels';
import { requireRole } from '@/lib/auth/current-user';
import { NextStep } from '@/features/journey/components/next-step';

export const metadata: Metadata = { title: 'Matches' };

export default function MatchesPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl text-ink">Programs that fit your profile</h1>
        <p className="text-sm text-ink/70">{MATCH_DISCLAIMER}</p>
      </header>
      <Suspense fallback={<p className="text-ink/60">Checking requirements…</p>}>
        <Matches />
      </Suspense>
      <NextStep page="matches" />
    </main>
  );
}

async function Matches() {
  await requireRole('student');
  const res = await getMatches();
  if (!res.profileReady) {
    return (
      <section className="rounded-xl border border-line bg-surface-strong p-5">
        <p className="font-medium text-ink">Add these to your profile first:</p>
        <ul className="mt-2 list-disc pl-5 text-ink/80">
          {res.missing.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        <Link href="/profile" className="mt-3 inline-block text-sm font-medium text-teal hover:underline">
          Go to my profile →
        </Link>
      </section>
    );
  }
  if (res.matches.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-surface-strong p-5 text-ink">
        No verified programs for your degree level and countries yet. Wayfare only lists programs whose requirements it has
        checked on official pages — more are added every week.
      </p>
    );
  }
  return (
    <>
      {MATCH_BUCKETS.map((bucket) => {
        const items = res.matches.filter((m) => m.bucket === bucket);
        if (items.length === 0) return null;
        const label = BUCKET_LABELS[bucket];
        return (
          <section key={bucket} className="flex flex-col gap-3">
            <div>
              <h2 className="font-display text-xl text-ink">{label.title}</h2>
              <p className="text-sm text-ink/70">{label.hint}</p>
            </div>
            <ul className="flex flex-col gap-3">
              {items.map((m) => (
                <li key={m.program.id} className="flex flex-col gap-3 rounded-xl border border-line bg-surface-strong p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link href={`/matches/${m.program.id}`} className="font-medium text-ink hover:text-teal">
                        {m.program.name}
                      </Link>
                      <p className="text-sm text-ink/70">
                        {m.program.university.name} · {m.program.university.city}, {m.program.university.countryCode}
                      </p>
                    </div>
                    {m.shortlisted && <StatusTag tone="ok">On my list</StatusTag>}
                  </div>
                  {m.program.status === 'needs_reverification' && (
                    <p role="status" className="text-sm font-medium text-status-attention-fg">
                      {PROGRAM_RECHECK_NOTICE}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {m.counts.meets > 0 && <StatusTag tone="ok">{m.counts.meets} met</StatusTag>}
                    {m.counts.does_not_meet > 0 && <StatusTag tone="attention">{m.counts.does_not_meet} not met yet</StatusTag>}
                    {m.counts.uncertain > 0 && <StatusTag tone="progress">{m.counts.uncertain} uncertain</StatusTag>}
                    {m.deadlinesPassed && <span className="text-xs text-ink/70">This intake’s deadlines have passed</span>}
                  </div>
                  {m.nextDeadline && (
                    <div className="flex flex-col gap-1">
                      <p className="font-mono text-xs text-ink">
                        apply by {m.nextDeadline.dueOn} ({m.nextDeadline.timezone})
                        {m.nextDeadline.appliesTo ? ` · ${m.nextDeadline.appliesTo}` : ''}
                      </p>
                      {m.otherDeadlines.length > 0 && <p className="text-xs text-ink/80">{SEVERAL_DEADLINES_NOTICE}</p>}
                      <SourceBadge source={m.nextDeadline.source} />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/matches/${m.program.id}`} className="rounded-md border border-line px-4 py-2.5 text-sm font-medium text-ink hover:bg-teal-tint">
                      See why
                    </Link>
                    <ShortlistButton programId={m.program.id} shortlisted={m.shortlisted} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
