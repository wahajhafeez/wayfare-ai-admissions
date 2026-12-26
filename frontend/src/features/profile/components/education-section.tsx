'use client';

import { MAX_EDUCATION_RECORDS, type EducationRecord } from '@wayfare/shared';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { StatusTag } from '@/components/ui/status-tag';
import { IDLE } from '@/lib/forms/form-state';
import { deleteEducationRecordAction } from '../actions';
import { EDUCATION_LEVEL_LABELS, formatGrade } from '../labels';
import { EducationForm } from './education-form';

type Editing = { mode: 'none' } | { mode: 'new' } | { mode: 'edit'; id: string };

export function EducationSection({ records }: { records: EducationRecord[] }) {
  const [editing, setEditing] = useState<Editing>({ mode: 'none' });
  const [deleteState, deleteAction, deleting] = useActionState(deleteEducationRecordAction, IDLE);
  const close = () => setEditing({ mode: 'none' });

  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={deleteState.message} />
      {records.length === 0 && editing.mode !== 'new' && (
        <p className="text-sm text-ink/70">
          Add each qualification you have, starting with Matric or O Levels.
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {records.map((r) =>
          editing.mode === 'edit' && editing.id === r.id ? (
            <li key={r.id}>
              <EducationForm record={r} onDone={close} />
            </li>
          ) : (
            <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-line bg-surface-strong p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="font-medium text-ink">{EDUCATION_LEVEL_LABELS[r.level]}</p>
                <p className="text-sm text-ink/70">
                  {r.institution} · {r.awardingBody}
                  {r.fieldOfStudy ? ` · ${r.fieldOfStudy}` : ''}
                </p>
                <p className="mt-1 font-mono text-xs text-ink/80">
                  {formatGrade(r)} · {r.status === 'in_progress' ? 'expected' : 'completed'} {r.completionYear}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {r.status === 'in_progress' && <StatusTag tone="progress">In progress</StatusTag>}
                <Button type="button" variant="secondary" onClick={() => setEditing({ mode: 'edit', id: r.id })}>
                  Edit
                </Button>
                <form action={deleteAction}>
                  <input type="hidden" name="id" value={r.id} />
                  <Button type="submit" variant="secondary" pending={deleting} aria-label={`Remove ${EDUCATION_LEVEL_LABELS[r.level]}`}>
                    Remove
                  </Button>
                </form>
              </div>
            </li>
          ),
        )}
      </ul>

      {editing.mode === 'new' ? (
        <EducationForm onDone={close} />
      ) : (
        records.length < MAX_EDUCATION_RECORDS && (
          <div>
            <Button type="button" variant="secondary" onClick={() => setEditing({ mode: 'new' })}>
              + Add qualification
            </Button>
          </div>
        )
      )}
    </div>
  );
}
