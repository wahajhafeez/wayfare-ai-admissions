'use client';

import {
  ENGLISH_TESTS,
  MAX_TEST_SCORES,
  SUBSCORE_KEYS,
  TEST_SCORE_RULES,
  TOEFL_IBT_BAND_SCALE,
  TOEFL_IBT_BAND_SCALE_FROM,
  scoreBandFor,
  TEST_STATUSES,
  type EnglishTest,
  type TestScore,
} from '@wayfare/shared';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { StatusTag } from '@/components/ui/status-tag';
import { TextField } from '@/components/ui/text-field';
import { IDLE, type FormState } from '@/lib/forms/form-state';
import { deleteTestScoreAction, saveTestScoreAction } from '../actions';
import { ENGLISH_TEST_LABELS, TEST_STATUS_LABELS } from '../labels';
import { keepValuesOnSubmit } from '@/lib/forms/keep-values-on-submit';

// Rust (attention) is reserved for genuine urgency, so "planned" stays neutral.
const STATUS_TONE = { taken: 'ok', booked: 'progress', planned: 'progress' } as const;
const STATUS_SHORT = { taken: 'Taken', booked: 'Booked', planned: 'Planned' } as const;

function TestScoreForm({ score, onDone }: { score?: TestScore; onDone: () => void }) {
  const [test, setTest] = useState<EnglishTest>(score?.test ?? 'ielts_academic');
  const [status, setStatus] = useState<TestScore['status']>(score?.status ?? 'taken');
  const [state, action, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await saveTestScoreAction(prev, fd);
    if (result.status === 'success') onDone();
    return result;
  }, IDLE);
  const e = state.fieldErrors ?? {};
  const [testDate, setTestDate] = useState(score?.testDate ?? '');
  // TOEFL iBT: 1–6 for tests from 21 Jan 2026, 0–120 before; the date picks the scale.
  const rules = test === 'toefl_ibt' ? scoreBandFor(test, score?.overall ?? undefined, testDate || undefined) : TEST_SCORE_RULES[test];
  const scaleHint =
    test === 'toefl_ibt'
      ? rules === TOEFL_IBT_BAND_SCALE
        ? `${rules.min}–${rules.max} (tests from ${TOEFL_IBT_BAND_SCALE_FROM} are scored 1–6)`
        : `${rules.min}–${rules.max} (tests before ${TOEFL_IBT_BAND_SCALE_FROM} are scored 0–120)`
      : `${rules.min}–${rules.max}`;

  return (
    <form action={action} onSubmit={keepValuesOnSubmit(action)} noValidate className="flex flex-col gap-4 rounded-xl border border-line bg-paper/60 p-4">
      {score && <input type="hidden" name="id" value={score.id} />}
      <FormAlert message={state.message} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Test" name="test" value={test} onChange={(ev) => setTest(ev.target.value as EnglishTest)} error={e.test}>
          {ENGLISH_TESTS.map((t) => (
            <option key={t} value={t}>
              {ENGLISH_TEST_LABELS[t]}
            </option>
          ))}
        </SelectField>
        <SelectField label="Status" name="status" value={status} onChange={(ev) => setStatus(ev.target.value as TestScore['status'])} error={e.status}>
          {TEST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {TEST_STATUS_LABELS[s]}
            </option>
          ))}
        </SelectField>
      </div>

      {status === 'taken' && (
        <>
          <TextField
            label="Overall score"
            name="overall"
            type="number"
            inputMode="decimal"
            step={rules.step}
            min={rules.min}
            max={rules.max}
            defaultValue={score?.overall ?? ''}
            hint={scaleHint}
            error={e.overall}
          />
          {rules.sub && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {SUBSCORE_KEYS.map((k) => (
                <TextField
                  key={k}
                  label={`${k[0]!.toUpperCase()}${k.slice(1)}`}
                  name={`subscores.${k}`}
                  type="number"
                  inputMode="decimal"
                  step={rules.sub!.step}
                  defaultValue={score?.subscores?.[k] ?? ''}
                  error={e[`subscores.${k}`]}
                />
              ))}
            </div>
          )}
        </>
      )}

      {status !== 'planned' && (
        <TextField
          label="Test date"
          name="testDate"
          type="date"
          defaultValue={score?.testDate ?? ''}
          onChange={(ev) => setTestDate(ev.target.value)}
          error={e.testDate}
        />
      )}

      <div className="flex gap-2">
        <Button type="submit" pending={pending}>
          {pending ? 'Saving…' : score ? 'Save changes' : 'Add test'}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function TestScoresSection({ scores }: { scores: TestScore[] }) {
  const [editing, setEditing] = useState<'new' | string | null>(null);
  const [deleteState, deleteAction, deleting] = useActionState(deleteTestScoreAction, IDLE);
  const close = () => setEditing(null);

  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={deleteState.message} />
      {scores.length === 0 && editing !== 'new' && (
        <p className="text-sm text-ink/70">
          Add an English test you’ve taken, booked or plan to take. Programs set their own minimums;
          Matches compares your result with each program’s verified minimum.
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {scores.map((s) =>
          editing === s.id ? (
            <li key={s.id}>
              <TestScoreForm score={s} onDone={close} />
            </li>
          ) : (
            <li key={s.id} className="flex flex-col gap-2 rounded-xl border border-line bg-surface-strong p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-ink">{ENGLISH_TEST_LABELS[s.test]}</p>
                <p className="font-mono text-xs text-ink/80">
                  {s.overall !== null ? `Overall ${s.overall}` : 'No result yet'}
                  {s.subscores
                    ? ` · ${SUBSCORE_KEYS.filter((k) => s.subscores?.[k] !== undefined)
                        .map((k) => `${k[0]!.toUpperCase()} ${s.subscores![k]}`)
                        .join(' ')}`
                    : ''}
                  {s.testDate ? ` · ${s.testDate}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <StatusTag tone={STATUS_TONE[s.status]}>{STATUS_SHORT[s.status]}</StatusTag>
                <Button type="button" variant="secondary" onClick={() => setEditing(s.id)}>
                  Edit
                </Button>
                <form action={deleteAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <Button type="submit" variant="secondary" pending={deleting} aria-label={`Remove ${ENGLISH_TEST_LABELS[s.test]}`}>
                    Remove
                  </Button>
                </form>
              </div>
            </li>
          ),
        )}
      </ul>
      {editing === 'new' ? (
        <TestScoreForm onDone={close} />
      ) : (
        scores.length < MAX_TEST_SCORES && (
          <div>
            <Button type="button" variant="secondary" onClick={() => setEditing('new')}>
              + Add English test
            </Button>
          </div>
        )
      )}
    </div>
  );
}
