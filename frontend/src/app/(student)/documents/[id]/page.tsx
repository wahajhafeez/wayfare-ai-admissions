import { isAnalyzable, type DocumentDto, type ExtractionDto, type ProfileSuggestions } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { StatusTag } from '@/components/ui/status-tag';
import { AnalyzeForm } from '@/features/documents/components/analyze-form';
import { AutoRefresh } from '@/features/documents/components/auto-refresh';
import { ExtractionTable } from '@/features/documents/components/extraction-table';
import { ProfileChangesForm } from '@/features/documents/components/profile-changes-form';
import { getExtraction, getMyDocument, getProfileChanges } from '@/features/documents/data';
import { DOCUMENT_STATUS_TAGS, DOCUMENT_TYPE_LABELS } from '@/features/documents/labels';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Document' };

export default function DocumentPage({ params }: PageProps<'/documents/[id]'>) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <Link href="/documents" className="text-sm font-medium text-teal underline-offset-4 hover:underline">
        ← All documents
      </Link>
      {/* Reads the session and per-user data, so it streams behind a boundary (cacheComponents). */}
      <Suspense fallback={<p className="text-ink/60">Loading the document…</p>}>
        <DocumentReading params={params} />
      </Suspense>
    </main>
  );
}

async function DocumentReading({ params }: { params: PageProps<'/documents/[id]'>['params'] }) {
  await requireRole('student');
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const doc = await getMyDocument(id.data);
  if (!doc) notFound();
  const hasReading = doc.status === 'extracted' || doc.status === 'needs_review';
  const [reading, changes] = hasReading
    ? await Promise.all([getExtraction(doc.id), getProfileChanges(doc.id)])
    : [null, null];
  const tag = DOCUMENT_STATUS_TAGS[doc.status];

  return (
    <>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-3xl text-ink">{DOCUMENT_TYPE_LABELS[doc.type]}</h1>
          {tag && <StatusTag tone={tag.tone}>{tag.label}</StatusTag>}
        </div>
        <p className="truncate font-mono text-xs text-ink/70" title={doc.fileName}>
          {doc.fileName}
        </p>
      </header>
      <Body doc={doc} reading={reading} changes={changes} />
      <p className="border-t border-line pt-3 text-sm text-ink/70">
        Wayfare shows what it read and how sure it is. Check every value against your document before relying on it;
        the AI reader can make mistakes.
      </p>
    </>
  );
}

function Body({
  doc,
  reading,
  changes,
}: {
  doc: DocumentDto;
  reading: ExtractionDto | null;
  changes: ProfileSuggestions | null;
}) {
  if (!isAnalyzable(doc.type)) {
    return <p className="text-sm text-ink/70">This kind of document is stored for your applications but isn’t read automatically.</p>;
  }

  if (doc.status === 'processing') {
    return (
      <section aria-live="polite" className="rounded-xl border border-line bg-surface-strong p-5">
        <AutoRefresh />
        <p className="text-ink">Wayfare is reading this document. This usually takes under a minute.</p>
        <p className="mt-1 text-sm text-ink/70">This page updates by itself. You can leave and come back later.</p>
      </section>
    );
  }

  if (doc.status === 'uploaded' || doc.status === 'failed') {
    return (
      <section aria-labelledby="read-heading" className="flex flex-col gap-4 rounded-xl border border-line bg-surface-strong p-5">
        <h2 id="read-heading" className="font-display text-xl text-ink">
          Let Wayfare read this document
        </h2>
        {doc.status === 'failed' ? (
          <p className="rounded-md bg-status-attention-bg px-3 py-2 text-sm text-status-attention-fg">
            We couldn’t read this document last time. You can try again, or fill in your profile by hand.
          </p>
        ) : (
          <p className="text-sm text-ink/70">
            The AI reader fills in what it finds and marks anything it isn’t sure about, so you can confirm it.
            Nothing is sent to it until you agree.
          </p>
        )}
        <AnalyzeForm documentId={doc.id} again={doc.status === 'failed'} />
      </section>
    );
  }

  if (!reading) return <p className="text-sm text-ink/70">No reading yet.</p>;

  const lowCount = reading.fields.filter((f) => f.confidence === 'low' && !f.confirmedByStudent).length;
  return (
    <section aria-labelledby="reading-heading" className="flex flex-col gap-4">
      <h2 id="reading-heading" className="font-display text-xl text-ink">
        What Wayfare read
      </h2>
      {!reading.typeMatches && (
        <p className="rounded-md bg-status-attention-bg px-3 py-2 text-sm text-status-attention-fg">
          This doesn’t look like the type you chose ({DOCUMENT_TYPE_LABELS[doc.type]})
          {reading.detectedType !== 'other' ? `. It looks like: ${DOCUMENT_TYPE_LABELS[reading.detectedType]}` : ''}.
          Please check you uploaded the right file, or delete it and upload it with the right type.
        </p>
      )}
      {lowCount > 0 ? (
        <p className="rounded-md border-l-4 border-brass bg-status-progress-bg px-3 py-2 text-sm text-ink">
          {lowCount === 1 ? '1 value needs' : `${lowCount} values need`} your confirmation. Correct it if it’s wrong,
          or leave it empty if it isn’t on the document.
        </p>
      ) : (
        reading.typeMatches && (
          <p className="rounded-md border-l-4 border-teal bg-surface-strong px-3 py-2 text-sm text-ink">
            Everything Wayfare read is confirmed or was read clearly.
          </p>
        )
      )}
      <ExtractionTable documentId={doc.id} fields={reading.fields} />
      {changes && <ProfileChangesForm documentId={doc.id} suggestions={changes} typeMatches={reading.typeMatches} />}
      <details className="text-sm text-ink/70">
        <summary className="cursor-pointer">Read it again</summary>
        <div className="mt-3">
          <AnalyzeForm documentId={doc.id} again />
        </div>
      </details>
    </section>
  );
}
