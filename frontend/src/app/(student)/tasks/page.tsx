import { ROADMAP_OUTDATED_NOTICE, TASK_CHANGED_NOTICE, type RoadmapTask } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusTag } from '@/components/ui/status-tag';
import { TaskStatusSelect } from '@/features/roadmap/components/client-buttons';
import { getRoadmap } from '@/features/roadmap/data';
import { TASK_KIND_LABELS } from '@/features/roadmap/labels';
import { requireRole } from '@/lib/auth/current-user';
import { NextStep } from '@/features/journey/components/next-step';

export const metadata: Metadata = { title: 'Tasks' };

export default function TasksPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="font-serif text-3xl text-ink">Tasks, week by week</h1>
      <Suspense fallback={<p className="text-ink/60">Loading tasks…</p>}>
        <Tasks />
      </Suspense>
      <NextStep page="tasks" />
    </main>
  );
}

async function Tasks() {
  await requireRole('student');
  const { roadmap } = await getRoadmap();
  if (!roadmap) {
    return (
      <p className="rounded-xl border border-line bg-white p-5 text-ink">
        No tasks yet.{' '}
        <Link href="/roadmap" className="font-medium text-teal hover:underline">
          Build your roadmap →
        </Link>
      </p>
    );
  }
  const weeks = new Map<number, RoadmapTask[]>();
  for (const t of roadmap.tasks) weeks.set(t.weekIndex, [...(weeks.get(t.weekIndex) ?? []), t]);
  const done = roadmap.tasks.filter((t) => t.status === 'done').length;
  const titleByKey = new Map(roadmap.tasks.map((t) => [t.key, t.title]));

  return (
    <>
      <p className="font-mono text-xs text-ink/70">
        {done} of {roadmap.tasks.length} done
      </p>
      {roadmap.isOutdated && (
        <p role="status" className="rounded-xl border border-line bg-status-attention-bg p-4 text-sm text-status-attention-fg">
          {ROADMAP_OUTDATED_NOTICE}{' '}
          <Link href="/roadmap" className="font-medium underline">
            Go to your roadmap →
          </Link>
        </p>
      )}
      {[...weeks.entries()]
        .sort(([a], [b]) => a - b)
        .map(([week, tasks]) => (
          <section key={week} className="flex flex-col gap-3">
            <h2 className="font-serif text-xl text-ink">Week {week}</h2>
            <ul className="flex flex-col gap-3">
              {tasks.map((t) => (
                <li key={t.id} className="flex flex-col gap-2 rounded-xl border border-line bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <p className={`font-medium ${t.status === 'done' ? 'text-ink/60 line-through' : 'text-ink'}`}>{t.title}</p>
                      <p className="font-mono text-xs text-ink/70">
                        {TASK_KIND_LABELS[t.kind]}
                        {t.dueOn ? ` · due ${t.dueOn}` : ''}
                      </p>
                    </div>
                    <TaskStatusSelect taskId={t.id} status={t.status} label={t.title} />
                  </div>
                  <p className="text-sm text-ink/80">{t.why}</p>
                  {t.dependsOnKeys.length > 0 && (
                    <p className="text-xs text-ink/70">
                      After: {t.dependsOnKeys.map((k) => titleByKey.get(k) ?? k).join(', ')}
                    </p>
                  )}
                  {t.atRisk && t.status !== 'done' && (
                    <StatusTag tone="attention">At risk — this may not finish before the deadline it serves</StatusTag>
                  )}
                  {t.changedSincePlan && <StatusTag tone="attention">{TASK_CHANGED_NOTICE}</StatusTag>}
                  {t.source && <SourceBadge source={t.source} />}
                </li>
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}
