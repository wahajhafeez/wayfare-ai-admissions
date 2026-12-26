import { ROADMAP_DISCLAIMER, ROADMAP_OUTDATED_NOTICE } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusTag } from '@/components/ui/status-tag';
import { GenerateRoadmapButton } from '@/features/roadmap/components/client-buttons';
import { getRoadmap } from '@/features/roadmap/data';
import { AUTHORITY_LABELS } from '@/features/roadmap/labels';
import { requireRole } from '@/lib/auth/current-user';
import { NextStep } from '@/features/journey/components/next-step';

export const metadata: Metadata = { title: 'Roadmap' };

export default function RoadmapPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl text-ink">Your roadmap</h1>
        <p className="text-sm text-ink/70">{ROADMAP_DISCLAIMER}</p>
      </header>
      <Suspense fallback={<p className="text-ink/60">Loading your plan…</p>}>
        <Roadmap />
      </Suspense>
      <NextStep page="plan" />
    </main>
  );
}

const estimate = (min: number | null, max: number | null): string | null => {
  if (min == null && max == null) return null;
  if (min != null && max != null) return min === max ? `about ${min} days` : `about ${min}–${max} days`;
  return `about ${min ?? max} days`;
};

async function Roadmap() {
  await requireRole('student');
  const { roadmap, hasAssessment } = await getRoadmap();

  if (!hasAssessment) {
    return (
      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface-strong p-5">
        <p className="text-ink">
          Your roadmap and attestation checklist are part of the one-time assessment. Shortlist programs on{' '}
          <Link href="/matches" className="font-medium text-teal hover:underline">
            Matches
          </Link>{' '}
          first, then get your plan.
        </p>
        <Link href="/assessment" className="self-start rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-on-teal hover:bg-teal-strong">
          See what’s included
        </Link>
      </section>
    );
  }

  if (!roadmap) {
    return (
      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface-strong p-5">
        <p className="text-ink">Build your plan from the programs on your list. You can rebuild it any time your list changes.</p>
        <GenerateRoadmapButton label="Build my roadmap" />
      </section>
    );
  }

  const atRisk = roadmap.tasks.filter((t) => t.atRisk && t.status !== 'done').length;
  // The fact behind "first deadline": the application task due that day, with its live source state.
  const anchorTask = roadmap.tasks.find((t) => t.kind === 'application' && t.dueOn !== null && t.dueOn === roadmap.anchorDeadline);
  return (
    <>
      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface-strong p-5">
        <p className="font-mono text-xs text-ink/70">
          built {roadmap.generatedAt.slice(0, 10)}
          {roadmap.anchorDeadline ? ` · first deadline ${roadmap.anchorDeadline}` : ' · no upcoming deadline on your list'}
          {` · ${roadmap.tasks.length} tasks`}
        </p>
        {anchorTask?.source && <SourceBadge source={anchorTask.source} />}
        {roadmap.isOutdated && (
          <p role="status" className="text-sm font-medium text-status-attention-fg">
            {ROADMAP_OUTDATED_NOTICE}
          </p>
        )}
        {atRisk > 0 && (
          <p className="text-sm font-medium text-status-attention-fg">
            {atRisk} {atRisk === 1 ? 'task is' : 'tasks are'} at risk of missing a deadline — start those now.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Link href="/tasks" className="rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-on-teal hover:bg-teal-strong">
            Open my tasks
          </Link>
          <GenerateRoadmapButton label="Rebuild from my list" />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-xl text-ink">Document checklist</h2>
        {roadmap.checklist.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface-strong p-5 text-sm text-ink/80">
            No verified attestation steps apply to you yet. Wayfare adds HEC, IBCC, MOFA and embassy steps only after
            checking them on official pages — until then, confirm with your university’s international office.
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {roadmap.checklist.map((s) => {
              const est = estimate(s.processingDaysMin, s.processingDaysMax);
              const waitsFor = roadmap.checklist.filter((o) => s.dependsOnStepIds.includes(o.id));
              return (
                <li key={s.id} className="flex flex-col gap-2 rounded-xl border border-line bg-surface-strong p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-medium text-ink">
                      {s.order}. {s.title}
                    </p>
                    <StatusTag tone="progress">{AUTHORITY_LABELS[s.authority]}</StatusTag>
                  </div>
                  <p className="text-sm text-ink/80">{s.why}</p>
                  {s.requiredDocuments.length > 0 && (
                    <div className="text-sm text-ink/80">
                      <p className="font-medium text-ink">Bring:</p>
                      <ul className="list-disc pl-5">
                        {s.requiredDocuments.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="font-mono text-xs text-ink/70">
                    {est ? `processing ${est} (estimate)` : 'processing time not published'}
                    {waitsFor.length > 0 ? ` · after: ${waitsFor.map((w) => w.title).join(', ')}` : ''}
                  </p>
                  {s.feeNote && <p className="text-xs text-ink/70">Fee: {s.feeNote} — verify the current fee on the official page.</p>}
                  {s.officialUrl && (
                    <a href={s.officialUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-teal hover:underline">
                      Official page →
                    </a>
                  )}
                  <SourceBadge source={s.source} />
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </>
  );
}
