'use client';

import { PROFILE_FIELD_LABELS, groupChanges, type ProfileSuggestions } from '@wayfare/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { StatusTag } from '@/components/ui/status-tag';
import { IDLE } from '@/lib/forms/form-state';
import { keepValuesOnSubmit } from '@/lib/forms/keep-values-on-submit';
import { applyExtractionAction } from '../actions';
import { CONFIDENCE_TAGS } from '../labels';

const show = (v: string | number | null) => (v === null || v === '' ? '—' : String(v));
const GROUP_LABELS: Record<string, string> = { grade: 'Grade', completion_date: 'Completion date', overall: 'Overall' };

/**
 * "Use these values on your profile": the reading next to the profile, value by value. Nothing is
 * copied until the student ticks it and presses the button — that tick is their confirmation.
 * Values that only mean something together (the grade; a date's year and month) share one tick.
 */
export function ProfileChangesForm({
  documentId,
  suggestions,
  typeMatches,
}: {
  documentId: string;
  suggestions: ProfileSuggestions;
  typeMatches: boolean;
}) {
  const [state, action, pending] = useActionState(applyExtractionAction, IDLE);
  const { target, changes, skipped } = suggestions;

  if (!target) {
    return (
      <section className="rounded-xl border border-line bg-surface-strong p-5 text-sm text-ink/70">
        This document isn’t linked to a qualification or test on your{' '}
        <Link href="/profile" className="font-medium text-teal underline-offset-4 hover:underline">
          profile
        </Link>
        , so there is nothing to copy across. Upload it again with the link set, or update your profile by hand.
      </section>
    );
  }
  const where = target === 'education_record' ? 'qualification' : 'English test';
  const groups = groupChanges(changes);
  const fieldLabel = (key: string) => PROFILE_FIELD_LABELS[key] ?? GROUP_LABELS[key] ?? key;

  return (
    <section aria-labelledby="apply-heading" className="flex flex-col gap-4 rounded-xl border border-line bg-surface-strong p-5">
      <div>
        <h2 id="apply-heading" className="font-display text-xl text-ink">
          Use these values on your profile
        </h2>
        <p className="mt-1 text-sm text-ink/70">
          Compared with the linked {where}. Tick what the document gets right; values Wayfare wasn’t sure about start
          unticked{typeMatches ? '' : ', and so does everything else, because the document type didn’t match'}.
        </p>
      </div>

      {state.status === 'success' && (
        <p role="status" className="text-sm text-status-ok-fg">
          {state.message}
        </p>
      )}

      {changes.length === 0 ? (
        state.status !== 'success' && <p className="text-sm text-ink">Your {where} already matches this document.</p>
      ) : (
        <form action={action} onSubmit={keepValuesOnSubmit(action)} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={documentId} />
          <ul className="divide-y divide-line">
            {groups.map(({ group, changes: list }) => {
              // Only clearly read or student-confirmed values start ticked (product rule #4).
              const sure = typeMatches && list.every((c) => c.confirmedByStudent || c.confidence === 'high');
              const confirmed = list.every((c) => c.confirmedByStudent);
              const weakest = list.reduce((w, c) => (rank(c.confidence) < rank(w) ? c.confidence : w), list[0]!.confidence);
              const keys = [...new Set(list.map((c) => c.sourceKey))].join(',');
              return (
                <li key={group} className="grid gap-1 py-2 sm:grid-cols-[auto_1fr_auto] sm:items-start sm:gap-3">
                  <label className="flex items-center gap-2 text-sm font-medium text-ink">
                    <input
                      type="checkbox"
                      name="sourceKeys"
                      value={keys}
                      defaultChecked={sure}
                      disabled={pending}
                      className="accent-teal"
                    />
                    {list.length === 1 ? list[0]!.label : (GROUP_LABELS[group] ?? group)}
                  </label>
                  <ul className="flex flex-col gap-0.5 font-mono text-sm text-ink">
                    {list.map((c) => (
                      <li key={c.field}>
                        {list.length > 1 && <span className="font-sans text-ink/70">{c.label}: </span>}
                        <span className="text-ink/50 line-through">{show(c.current)}</span>
                        <span aria-hidden className="px-2 text-ink/50">
                          →
                        </span>
                        <span>{show(c.proposed)}</span>
                      </li>
                    ))}
                  </ul>
                  <StatusTag tone={confirmed ? 'ok' : CONFIDENCE_TAGS[weakest].tone}>
                    {confirmed ? 'Confirmed by you' : CONFIDENCE_TAGS[weakest].label}
                  </StatusTag>
                </li>
              );
            })}
          </ul>
          <FormAlert message={state.status === 'error' ? state.message : undefined} />
          {state.status === 'error' && state.fieldErrors && (
            <ul className="text-sm text-status-attention-fg">
              {Object.entries(state.fieldErrors).map(([k, m]) => (
                <li key={k}>
                  {fieldLabel(k.replace(/^sourceKeys\./, ''))}: {m}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" pending={pending}>
              Copy ticked values to my profile
            </Button>
            <Link href="/profile" className="text-sm font-medium text-teal underline-offset-4 hover:underline">
              Open profile
            </Link>
          </div>
        </form>
      )}

      {skipped.length > 0 && (
        <details className="text-sm text-ink/70">
          <summary className="cursor-pointer">
            {skipped.length === 1 ? '1 value' : `${skipped.length} values`} couldn’t be copied
          </summary>
          <ul className="mt-2 list-disc pl-5">
            {skipped.map((s) => (
              <li key={s.sourceKey}>
                <span className="font-mono">{s.sourceKey}</span>: {s.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

const rank = (c: 'high' | 'medium' | 'low') => ({ low: 0, medium: 1, high: 2 })[c];
