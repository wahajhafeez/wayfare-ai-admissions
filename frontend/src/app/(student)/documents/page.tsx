import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DocumentList } from '@/features/documents/components/document-list';
import { UploadForm, type LinkOption } from '@/features/documents/components/upload-form';
import { getMyDocuments } from '@/features/documents/data';
import { getMyProfile } from '@/features/profile/data';
import { EDUCATION_LEVEL_LABELS, ENGLISH_TEST_LABELS } from '@/features/profile/labels';
import { requireRole } from '@/lib/auth/current-user';
import { NextStep } from '@/features/journey/components/next-step';

export const metadata: Metadata = { title: 'Documents' };

export default function DocumentsPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="font-display text-3xl text-ink">Documents</h1>
        <p className="mt-1 text-sm text-ink/70">
          Only you can see these files. Downloads use links that expire after a few minutes, and
          Wayfare will ask you before any AI reads a document.
        </p>
      </div>
      <Suspense fallback={<p className="text-ink/60">Loading your documents…</p>}>
        <Documents />
      </Suspense>
      <NextStep page="documents" />
    </main>
  );
}

async function Documents() {
  await requireRole('student');
  const [{ educationRecords, testScores }, documents] = await Promise.all([getMyProfile(), getMyDocuments()]);

  const qualifications: LinkOption[] = educationRecords.map((r) => ({
    id: r.id,
    label: `${EDUCATION_LEVEL_LABELS[r.level].split(' (')[0]} · ${r.completionYear}`,
    hasDocument: documents.some((d) => d.educationRecordId === r.id),
  }));
  const tests: LinkOption[] = testScores.map((s) => ({
    id: s.id,
    label: `${ENGLISH_TEST_LABELS[s.test]}${s.testDate ? ` · ${s.testDate}` : ''}`,
    hasDocument: documents.some((d) => d.testScoreId === s.id),
  }));
  const linkLabels = Object.fromEntries([...qualifications, ...tests].map((o) => [o.id, o.label]));

  return (
    <>
      <section aria-labelledby="upload-heading" className="rounded-xl border border-line bg-surface-strong p-5">
        <h2 id="upload-heading" className="mb-4 font-display text-xl text-ink">
          Upload a document
        </h2>
        <UploadForm qualifications={qualifications} tests={tests} />
      </section>
      <section aria-labelledby="list-heading" className="flex flex-col gap-3">
        <h2 id="list-heading" className="font-display text-xl text-ink">
          Your documents
        </h2>
        <DocumentList documents={documents} linkLabels={linkLabels} />
      </section>
    </>
  );
}
