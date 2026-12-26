'use client';

import type { DocumentDto } from '@wayfare/shared';
import Link from 'next/link';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { StatusTag } from '@/components/ui/status-tag';
import { IDLE } from '@/lib/forms/form-state';
import { deleteDocumentAction } from '../actions';
import { DOCUMENT_STATUS_TAGS, DOCUMENT_TYPE_LABELS, formatBytes, readingLinkLabel } from '../labels';

export function DocumentList({
  documents,
  linkLabels,
}: {
  documents: DocumentDto[];
  /** Label for a linked qualification or test, keyed by its id. */
  linkLabels: Record<string, string>;
}) {
  const [state, deleteAction, deleting] = useActionState(deleteDocumentAction, IDLE);

  if (documents.length === 0) {
    return <p className="text-sm text-ink/70">No documents yet. Start with your transcripts and passport.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <FormAlert message={state.message} />
      <ul className="flex flex-col gap-3">
        {documents.map((d) => {
          const tag = DOCUMENT_STATUS_TAGS[d.status];
          const link = (d.educationRecordId && linkLabels[d.educationRecordId]) || (d.testScoreId && linkLabels[d.testScoreId]);
          const reading = readingLinkLabel(d);
          return (
            <li key={d.id} className="flex flex-col gap-2 rounded-xl border border-line bg-surface-strong p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-medium text-ink">
                  {DOCUMENT_TYPE_LABELS[d.type]}
                  {link ? <span className="font-normal text-ink/70"> · {link}</span> : null}
                </p>
                <p className="truncate font-mono text-xs text-ink/70" title={d.fileName}>
                  {d.fileName} · {formatBytes(d.sizeBytes)}
                  {d.uploadedAt ? ` · ${d.uploadedAt.slice(0, 10)}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {tag && <StatusTag tone={tag.tone}>{tag.label}</StatusTag>}
                {reading && (
                  <Link
                    href={`/documents/${d.id}`}
                    className="rounded-md border border-line bg-surface-strong px-4 py-2.5 text-sm font-medium text-teal hover:bg-teal-tint"
                  >
                    {reading}
                  </Link>
                )}
                <a
                  href={`/documents/${d.id}/download`}
                  className="rounded-md border border-line bg-surface-strong px-4 py-2.5 text-sm font-medium text-ink hover:bg-teal-tint"
                >
                  Download
                </a>
                <form action={deleteAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <Button type="submit" variant="secondary" pending={deleting} aria-label={`Delete ${d.fileName}`}>
                    Delete
                  </Button>
                </form>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
