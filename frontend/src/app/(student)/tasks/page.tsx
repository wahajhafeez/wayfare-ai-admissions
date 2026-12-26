import { ROADMAP_OUTDATED_NOTICE, TASK_CHANGED_NOTICE, type RoadmapTask } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusTag } from '@/components/ui/status-tag';
import { NextStep } from '@/features/journey/components/next-step';
import { TaskStatusSelect } from '@/features/roadmap/components/client-buttons';
import { getRoadmap } from '@/features/roadmap/data';
import { TASK_KIND_LABELS, TASK_STATUS_LABELS } from '@/features/roadmap/labels';
import { BOARD_COLUMNS, donePercent, groupByWeek, groupForBoard } from '@/features/roadmap/task-views';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Tasks' };

export default function TasksPage({ searchParams }: PageProps<'/tasks'>) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="font-display text-3xl text-ink">Your tasks</h1>
      <Suspense fallback={<p className="text-ink/60">Loading tasks…</p>}>
        <Tasks searchParams={searchParams} />
      </Suspense>
      <NextStep page="tasks" />
    </main>
  );
}

const COLUMN_STYLE = {
  todo: 'border-t-brass',
  in_progress: 'border-t-teal',
  done: 'border-t-line',
} as const;

function TaskCard({ task, titleByKey, showWeek }: { task: RoadmapTask; titleByKey: Map<string, string>; showWeek: boolean }) {
  const done = task.status === 'done';
  return (
    <li className={`flex flex-col gap-2 rounded-xl border bg-surface-strong p-4 transition ${task.atRisk && !done ? 'border-rust/50' : 'border-line'}`}>
      <div className="flex items-start justify-between gap-2">
        <p className={`font-medium ${done ? 'text-ink/60 line-through' : 'text-ink'}`}>{task.title}</p>
        <TaskStatusSelect taskId={task.id} status={task.status} label={task.title} />
      </div>
      <p className="font-mono text-xs text-ink/70">
        {TASK_KIND_LABELS[task.kind]}
        {showWeek ? ` · week ${task.weekIndex}` : ''}
        {task.dueOn ? ` · due ${task.dueOn}` : ' · no date yet'}
      </p>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {task.status === 'blocked' && <StatusTag tone="attention">Blocked</StatusTag>}
        {task.atRisk && !done && <StatusTag tone="attention">At risk of missing its deadline</StatusTag>}
        {task.changedSincePlan && <StatusTag tone="attention">Changed since you built your plan</StatusTag>}
      </div>
      {/* The reasoning and the source stay one click away, so the board is quick to scan. */}
      <details className="group text-sm">
        <summary className="cursor-pointer list-none text-teal underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40">
          <span className="group-open:hidden">Why and source</span>
          <span className="hidden group-open:inline">Hide details</span>
        </summary>
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-ink/80">{task.why}</p>
          {task.dependsOnKeys.length > 0 && (
            <p className="text-xs text-ink/70">After: {task.dependsOnKeys.map((k) => titleByKey.get(k) ?? k).join(', ')}</p>
          )}
          {task.changedSincePlan && <p className="text-xs text-status-attention-fg">{TASK_CHANGED_NOTICE}</p>}
          {task.source ? <SourceBadge source={task.source} /> : <p className="text-xs text-ink/60">No single source: this is Wayfare’s planning suggestion.</p>}
        </div>
      </details>
    </li>
  );
}

async function Tasks({ searchParams }: { searchParams: PageProps<'/tasks'>['searchParams'] }) {
  await requireRole('student');
  const byWeek = (await searchParams).view === 'weeks';
  const { roadmap } = await getRoadmap();
  if (!roadmap) {
    return (
      <section className="flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-strong p-6">
        <p className="font-medium text-ink">No tasks yet</p>
        <p className="text-sm text-ink/70">Your tasks come from your roadmap: the programs on your list, their deadlines and your attestation steps.</p>
        <Link href="/roadmap" className="rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-on-teal transition hover:bg-teal-strong">
          Go to my roadmap →
        </Link>
      </section>
    );
  }
  const tasks = roadmap.tasks;
  const done = tasks.filter((t) => t.status === 'done').length;
  const titleByKey = new Map(tasks.map((t) => [t.key, t.title]));
  const tab = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-sm transition ${active ? 'bg-teal font-medium text-on-teal' : 'text-ink/80 hover:bg-teal-tint'}`;

  return (
    <>
      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface-strong p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-sm text-ink">
            {done} of {tasks.length} done
          </p>
          <nav aria-label="View" className="flex gap-1">
            <Link href="/tasks" aria-current={byWeek ? undefined : 'page'} className={tab(!byWeek)}>
              Board
            </Link>
            <Link href="/tasks?view=weeks" aria-current={byWeek ? 'page' : undefined} className={tab(byWeek)}>
              By week
            </Link>
          </nav>
        </div>
        <ProgressBar value={donePercent(tasks)} label="Tasks done" />
      </section>
      {roadmap.isOutdated && (
        <p role="status" className="rounded-xl border border-line bg-status-attention-bg p-4 text-sm text-status-attention-fg">
          {ROADMAP_OUTDATED_NOTICE}{' '}
          <Link href="/roadmap" className="font-medium underline">
            Go to your roadmap →
          </Link>
        </p>
      )}
      {byWeek ? (
        groupByWeek(tasks).map(([week, list]) => (
          <section key={week} className="flex flex-col gap-3">
            <h2 className="font-display text-xl text-ink">Week {week}</h2>
            <ul className="grid gap-3 md:grid-cols-2">
              {list.map((t) => (
                <TaskCard key={t.id} task={t} titleByKey={titleByKey} showWeek={false} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {BOARD_COLUMNS.map((column) => {
            const list = groupForBoard(tasks)[column];
            return (
              <section key={column} aria-labelledby={`col-${column}`} className={`flex flex-col gap-3 rounded-xl border-t-4 bg-paper-deep/60 p-3 ${COLUMN_STYLE[column]}`}>
                <h2 id={`col-${column}`} className="flex items-center justify-between px-1 font-medium text-ink">
                  {TASK_STATUS_LABELS[column]}
                  <span className="font-mono text-xs text-ink/60">{list.length}</span>
                </h2>
                {list.length === 0 ? (
                  <p className="px-1 pb-2 text-sm text-ink/60">{column === 'done' ? 'Nothing finished yet.' : 'Nothing here.'}</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {list.map((t) => (
                      <TaskCard key={t.id} task={t} titleByKey={titleByKey} showWeek />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
