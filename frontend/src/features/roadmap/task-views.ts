import type { RoadmapTask, TaskStatus } from '@wayfare/shared';

// How the task page groups tasks. Pure, so it is unit-tested.

export const BOARD_COLUMNS = ['todo', 'in_progress', 'done'] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

/** A blocked task is still something to do; it sits in "To do" with a Blocked tag. */
export const columnOf = (status: TaskStatus): BoardColumn => (status === 'blocked' ? 'todo' : status);

const byPlan = (a: RoadmapTask, b: RoadmapTask) =>
  a.weekIndex - b.weekIndex || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || a.title.localeCompare(b.title);

/** Tasks per board column, each in plan order (week, then due date). */
export function groupForBoard(tasks: readonly RoadmapTask[]): Record<BoardColumn, RoadmapTask[]> {
  const columns: Record<BoardColumn, RoadmapTask[]> = { todo: [], in_progress: [], done: [] };
  for (const t of [...tasks].sort(byPlan)) columns[columnOf(t.status)].push(t);
  return columns;
}

/** Tasks per week, weeks in order. */
export function groupByWeek(tasks: readonly RoadmapTask[]): [week: number, tasks: RoadmapTask[]][] {
  const weeks = new Map<number, RoadmapTask[]>();
  for (const t of [...tasks].sort(byPlan)) weeks.set(t.weekIndex, [...(weeks.get(t.weekIndex) ?? []), t]);
  return [...weeks.entries()].sort(([a], [b]) => a - b);
}

/** Whole-number share of tasks that are done, for the progress bar. 0 when there are no tasks. */
export const donePercent = (tasks: readonly RoadmapTask[]): number =>
  tasks.length === 0 ? 0 : Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100);
