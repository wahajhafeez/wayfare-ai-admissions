'use client';

import {
  DIVISIONS,
  EDUCATION_LEVELS,
  GRADING_SCHEMES,
  type EducationLevel,
  type EducationRecord,
  type GradingScheme,
} from '@wayfare/shared';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { IDLE, type FormState } from '@/lib/forms/form-state';
import { saveEducationRecordAction } from '../actions';
import {
  AWARDING_BODY_SUGGESTIONS,
  DEFAULT_SCHEME,
  EDUCATION_LEVEL_LABELS,
  GRADING_SCHEME_LABELS,
  LEVELS_WITH_DURATION,
} from '../labels';
import { keepValuesOnSubmit } from '@/lib/forms/keep-values-on-submit';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FIELD_PLACEHOLDER: Partial<Record<EducationLevel, string>> = {
  hssc: 'e.g. Pre-Engineering, ICS',
  matric: 'e.g. Science',
  bachelor: 'e.g. Computer Science',
  master: 'e.g. Data Science',
};

let rowSeq = 0;
const newRow = (name = '', grade = '') => ({ key: ++rowSeq, name, grade });

export function EducationForm({ record, onDone }: { record?: EducationRecord; onDone: () => void }) {
  const [level, setLevel] = useState<EducationLevel>(record?.level ?? 'bachelor');
  const [scheme, setScheme] = useState<GradingScheme>(record?.gradingScheme ?? DEFAULT_SCHEME[level]);
  const [status, setStatus] = useState(record?.status ?? 'completed');
  const [subjects, setSubjects] = useState(() =>
    record?.subjects.length ? record.subjects.map((s) => newRow(s.name, s.grade ?? '')) : [newRow()],
  );

  const [state, action, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveEducationRecordAction(prev, fd);
    if (result.status === 'success') onDone();
    return result;
  }, IDLE);
  const e = state.fieldErrors ?? {};

  const onLevelChange = (next: EducationLevel) => {
    setLevel(next);
    if (!record) setScheme(DEFAULT_SCHEME[next]); // keep the student's choice when editing
  };

  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} noValidate className="flex flex-col gap-4 rounded-xl border border-line bg-paper/60 p-4">
      {record && <input type="hidden" name="id" value={record.id} />}
      <FormAlert message={state.message} />

      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Qualification" name="level" value={level} onChange={(ev) => onLevelChange(ev.target.value as EducationLevel)} error={e.level}>
          {EDUCATION_LEVELS.map((l) => (
            <option key={l} value={l}>
              {EDUCATION_LEVEL_LABELS[l]}
            </option>
          ))}
        </SelectField>
        <SelectField label="Status" name="status" value={status} onChange={(ev) => setStatus(ev.target.value as typeof status)} error={e.status}>
          <option value="completed">Completed</option>
          <option value="in_progress">In progress</option>
        </SelectField>
      </div>

      <TextField label="School, college or university" name="institution" defaultValue={record?.institution} error={e.institution} />
      <TextField
        label="Board or awarding body"
        name="awardingBody"
        list="awarding-bodies"
        defaultValue={record?.awardingBody}
        hint="e.g. BISE Lahore, Federal Board, Cambridge, or your university"
        error={e.awardingBody}
      />
      <datalist id="awarding-bodies">
        {AWARDING_BODY_SUGGESTIONS.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Field or group (optional)"
          name="fieldOfStudy"
          placeholder={FIELD_PLACEHOLDER[level]}
          defaultValue={record?.fieldOfStudy ?? ''}
          error={e.fieldOfStudy}
        />
        {LEVELS_WITH_DURATION.includes(level) && (
          <TextField
            label="Programme length (years)"
            name="durationYears"
            type="number"
            inputMode="numeric"
            min={1}
            max={7}
            defaultValue={record?.durationYears ?? ''}
            hint="e.g. 2 for BA/BSc, 4 for BS"
            error={e.durationYears}
          />
        )}
      </div>

      <fieldset className="flex flex-col gap-4 border-t border-line pt-4">
        <legend className="sr-only">Grades</legend>
        <SelectField
          label={status === 'in_progress' ? 'How is it graded? (current result)' : 'How is it graded?'}
          name="gradingScheme"
          value={scheme}
          onChange={(ev) => setScheme(ev.target.value as GradingScheme)}
          hint="Enter it exactly as your transcript or certificate shows it. We never convert grades."
          error={e.gradingScheme}
        >
          {GRADING_SCHEMES.map((s) => (
            <option key={s} value={s}>
              {GRADING_SCHEME_LABELS[s]}
            </option>
          ))}
        </SelectField>

        {scheme === 'cgpa' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="CGPA" name="gradeValue" type="number" inputMode="decimal" step="0.01" defaultValue={record?.gradeValue ?? ''} error={e.gradeValue} />
            <TextField label="Out of" name="gradeScale" type="number" inputMode="decimal" step="0.01" defaultValue={record?.gradeScale ?? 4} error={e.gradeScale} />
          </div>
        )}
        {scheme === 'percentage' && (
          <TextField label="Percentage" name="gradeValue" type="number" inputMode="decimal" step="0.01" defaultValue={record?.gradeValue ?? ''} error={e.gradeValue} />
        )}
        {scheme === 'marks' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Marks obtained" name="gradeValue" type="number" inputMode="numeric" defaultValue={record?.gradeValue ?? ''} error={e.gradeValue} />
            <TextField label="Total marks" name="gradeScale" type="number" inputMode="numeric" defaultValue={record?.gradeScale ?? ''} error={e.gradeScale} />
          </div>
        )}
        {scheme === 'division' && (
          <SelectField label="Division" name="division" defaultValue={record?.division ?? ''} error={e.division}>
            <option value="" disabled>
              Choose
            </option>
            {DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {d[0]!.toUpperCase() + d.slice(1)}
              </option>
            ))}
          </SelectField>
        )}

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-ink">
            {scheme === 'letter_grades' ? 'Subjects and grades' : 'Main subjects (optional)'}
          </p>
          {subjects.map((row, i) => (
            <div key={row.key} className="flex gap-2">
              <input
                aria-label={`Subject ${i + 1}`}
                name="subjectName"
                defaultValue={row.name}
                placeholder="Subject"
                className="min-w-0 flex-1 rounded-md border border-line bg-surface-strong px-3 py-2 text-sm"
              />
              <input
                aria-label={`Grade for subject ${i + 1}`}
                name="subjectGrade"
                defaultValue={row.grade}
                placeholder="Grade"
                className="w-24 rounded-md border border-line bg-surface-strong px-3 py-2 text-sm"
              />
              {subjects.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSubjects((rows) => rows.filter((r) => r.key !== row.key))}
                  className="px-2 text-sm text-ink/60 hover:text-rust"
                  aria-label={`Remove subject ${i + 1}`}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          {e.subjects && <p className="text-sm text-status-attention-fg">{e.subjects}</p>}
          {subjects.length < 30 && (
            <button type="button" onClick={() => setSubjects((rows) => [...rows, newRow()])} className="self-start text-sm font-medium text-teal hover:underline">
              + Add subject
            </button>
          )}
        </div>
      </fieldset>

      <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <TextField
          label={status === 'in_progress' ? 'Expected to finish (year)' : 'Completed in (year)'}
          name="completionYear"
          type="number"
          inputMode="numeric"
          defaultValue={record?.completionYear ?? ''}
          error={e.completionYear}
        />
        <SelectField label="Month (optional)" name="completionMonth" defaultValue={record?.completionMonth ?? ''} error={e.completionMonth}>
          <option value="">—</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="flex gap-2">
        <Button type="submit" pending={pending}>
          {pending ? 'Saving…' : record ? 'Save changes' : 'Add qualification'}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
