import type { RoadmapTask } from '@wayfare/shared';
import { describe, expect, it } from 'vitest';
import { columnOf, donePercent, groupByWeek, groupForBoard } from './task-views';

const task = (over: Partial<RoadmapTask>): RoadmapTask => ({
  id: '01a21400-0000-7000-8000-000000000001',
  key: 'k',
  kind: 'documents',
  title: 'T',
  why: 'why',
  weekIndex: 1,
  dueOn: null,
  status: 'todo',
  programId: null,
  source: null,
  dependsOnKeys: [],
  atRisk: false,
  changedSincePlan: false,
  ...over,
});

describe('task views', () => {
  const tasks = [
    task({ title: 'Apply', weekIndex: 8, dueOn: '2027-01-15' }),
    task({ title: 'HEC', weekIndex: 2, status: 'in_progress' }),
    task({ title: 'Blocked one', weekIndex: 3, status: 'blocked' }),
    task({ title: 'Collect', weekIndex: 1, status: 'done' }),
    task({ title: 'English test', weekIndex: 1, dueOn: '2026-12-20' }),
  ];

  it('puts every task in exactly one board column, in plan order', () => {
    const board = groupForBoard(tasks);
    expect(board.todo.map((t) => t.title)).toEqual(['English test', 'Blocked one', 'Apply']);
    expect(board.in_progress.map((t) => t.title)).toEqual(['HEC']);
    expect(board.done.map((t) => t.title)).toEqual(['Collect']);
    expect(board.todo.length + board.in_progress.length + board.done.length).toBe(tasks.length);
    expect(columnOf('blocked')).toBe('todo');
  });

  it('groups by week in order, dated tasks before undated ones', () => {
    const weeks = groupByWeek(tasks);
    expect(weeks.map(([w]) => w)).toEqual([1, 2, 3, 8]);
    expect(weeks[0]?.[1].map((t) => t.title)).toEqual(['English test', 'Collect']);
  });

  it('reports progress as a share of tasks done, never as anything else', () => {
    expect(donePercent(tasks)).toBe(20);
    expect(donePercent([])).toBe(0);
  });
});
