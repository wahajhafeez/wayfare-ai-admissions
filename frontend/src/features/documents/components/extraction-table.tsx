'use client';

import type { ExtractedField } from '@wayfare/shared';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { StatusTag } from '@/components/ui/status-tag';
import { IDLE } from '@/lib/forms/form-state';
import { reviewFieldAction } from '../actions';
import { CONFIDENCE_TAGS, EXTRACTION_FIELD_LABELS } from '../labels';

/** "What Wayfare read": every value with its confidence; low ones can be confirmed or corrected inline. */
export function ExtractionTable({ documentId, fields }: { documentId: string; fields: ExtractedField[] }) {
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface-strong">
      {fields.map((field) => (
        <li key={field.key} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 sm:w-44">
            <p className="text-sm font-medium text-ink">{EXTRACTION_FIELD_LABELS[field.key]}</p>
          </div>
          <div className="min-w-0 flex-1">
            {field.confidence === 'low' && !field.confirmedByStudent ? (
              <ConfirmField documentId={documentId} field={field} />
            ) : (
              <p className={`font-mono text-sm ${field.value === null ? 'text-ink/60' : 'text-ink'}`}>
                {field.value ?? 'Not on the document'}
              </p>
            )}
            {field.evidence && !field.confirmedByStudent && <p className="mt-1 text-xs text-ink/60">{field.evidence}</p>}
          </div>
          <div className="shrink-0">
            {field.confirmedByStudent ? (
              <StatusTag tone="ok">Confirmed by you</StatusTag>
            ) : (
              <StatusTag tone={CONFIDENCE_TAGS[field.confidence].tone}>{CONFIDENCE_TAGS[field.confidence].label}</StatusTag>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function ConfirmField({ documentId, field }: { documentId: string; field: ExtractedField }) {
  const [state, action, pending] = useActionState(reviewFieldAction, IDLE);
  const inputId = `field-${field.key}`;
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="id" value={documentId} />
      <input type="hidden" name="key" value={field.key} />
      <label htmlFor={inputId} className="sr-only">
        {EXTRACTION_FIELD_LABELS[field.key]}
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          name="value"
          defaultValue={field.value ?? ''}
          maxLength={200}
          placeholder="Leave empty if it isn’t on the document"
          className="w-full min-w-0 rounded-md border border-line bg-surface-strong px-3 py-2 font-mono text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
        />
        <Button type="submit" pending={pending} className="shrink-0 px-3 py-2">
          Confirm
        </Button>
      </div>
      {state.status === 'error' && (
        <p role="alert" className="text-xs text-status-attention-fg">
          {state.message}
        </p>
      )}
    </form>
  );
}
