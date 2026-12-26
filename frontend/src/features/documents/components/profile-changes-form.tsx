'use client';

import type { ProfileSuggestions } from '@wayfare/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { StatusTag } from '@/components/ui/status-tag';
import { IDLE } from '@/lib/forms/form-state';
import { applyExtractionAction } from '../actions';
import { CONFIDENCE_TAGS } from '../labels';

const show = (v: string | number | null) => (v === null || v === '' ? '—' : String(v));

/**
 * "Use these values on your profile": the reading next to the profile, value by value. Nothing is
 * copied until the student ticks it and presses the button — that tick is their confirmation.
 */
export function ProfileChangesForm({ documentId, suggestions }: { documentId: string; suggestions: ProfileSuggestions }) {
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

  return (
    <section aria-labelledby="apply-heading" className="flex flex-col gap-4 rounded-xl border border-line bg-surface-strong p-5">
      <div>
        <h2 id="apply-heading" className="font-display text-xl text-ink">
          Use these values on your profile
        </h2>
        <p className="mt-1 text-sm text-ink/70">
          Compared with the linked {where}. Tick what the document gets right; values Wayfare wasn’t sure about start
          unticked.
        </p>
      </div>

      {changes.length === 0 ? (
        <p className="text-sm text-ink">
          {state.status === 'success' ? state.message : `Your ${where} already matches this document.`}
        </p>
      ) : (
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={documentId} />
          <ul className="divide-y divide-line">
            {changes.map((c) => (
              <li key={`${c.sourceKey}-${c.field}`} className="grid gap-1 py-2 sm:grid-cols-[auto_1fr_auto] sm:items-center sm:gap-3">
                <label className="flex items-center gap-2 text-sm font-medium text-ink">
                  {/* Only clearly read or student-confirmed values start ticked; low/medium ones are opt-in (rule #4). */}
                  <input
                    type="checkbox"
                    name="sourceKeys"
                    value={c.sourceKey}
                    defaultChecked={c.confirmedByStudent || c.confidence === 'high'}
                    disabled={pending}
                    className="accent-teal"
                  />
                  {c.label}
                </label>
                <p className="font-mono text-sm text-ink">
                  <span className="text-ink/50 line-through">{show(c.current)}</span>
                  <span aria-hidden className="px-2 text-ink/50">
                    →
                  </span>
                  <span>{show(c.proposed)}</span>
                </p>
                <StatusTag tone={c.confirmedByStudent ? 'ok' : CONFIDENCE_TAGS[c.confidence].tone}>
                  {c.confirmedByStudent ? 'Confirmed by you' : CONFIDENCE_TAGS[c.confidence].label}
                </StatusTag>
              </li>
            ))}
          </ul>
          <FormAlert message={state.status === 'error' ? state.message : undefined} />
          {state.status === 'error' && state.fieldErrors && (
            <ul className="text-sm text-status-attention-fg">
              {Object.entries(state.fieldErrors).map(([k, m]) => (
                <li key={k}>
                  {k}: {m}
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
