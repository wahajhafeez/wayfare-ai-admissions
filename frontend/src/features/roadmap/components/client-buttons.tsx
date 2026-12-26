'use client';

import { TASK_STATUSES, type TaskStatus } from '@wayfare/shared';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { generateRoadmapAction, setTaskStatusAction } from '../actions';
import { TASK_STATUS_LABELS } from '../labels';

export function GenerateRoadmapButton({ label }: { label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | undefined>();
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        pending={pending}
        onClick={() =>
          start(async () => {
            const r = await generateRoadmapAction();
            setError(r.status === 'error' ? r.message : undefined);
          })
        }
      >
        {pending ? 'Building your plan…' : label}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-status-attention-fg">
          {error}
        </p>
      )}
    </div>
  );
}

export function TaskStatusSelect({ taskId, status, label }: { taskId: string; status: TaskStatus; label: string }) {
  const [pending, start] = useTransition();
  const [value, setValue] = useState(status);
  const [error, setError] = useState<string | undefined>();
  return (
    <div className="flex flex-col items-end gap-1">
      <select
        aria-label={`Status of “${label}”`}
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as TaskStatus;
          const previous = value;
          setValue(next);
          start(async () => {
            const r = await setTaskStatusAction(taskId, next);
            if (r.status === 'error') {
              // Show what is actually saved, and say that the change didn't go through.
              setValue(previous);
              setError(r.message ?? 'That didn’t save. Please try again.');
            } else setError(undefined);
          });
        }}
        className="rounded-md border border-line bg-surface-strong px-2 py-1.5 text-sm text-ink focus-visible:ring-2 focus-visible:ring-teal/40"
      >
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {TASK_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="text-xs text-status-attention-fg">
          {error}
        </p>
      )}
    </div>
  );
}
