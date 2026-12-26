import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { saveSourceAction } from '@/features/catalog/actions';
import { ActionForm } from '@/features/catalog/components/action-form';
import { AdminSection } from '@/features/catalog/components/admin-section';
import { SourceFields } from '@/features/catalog/components/catalog-fields';
import { VerificationHistory, VerifySourceForm } from '@/features/catalog/components/verification';
import { getSource, getSourceLogs } from '@/features/catalog/data';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Source · Admin' };

export default function SourcePage({ params }: PageProps<'/admin/sources/[id]'>) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <Link href="/admin/sources" className="text-sm font-medium text-teal underline-offset-4 hover:underline">
        ← All sources
      </Link>
      <Suspense fallback={<p className="text-ink/60">Loading…</p>}>
        <EditSource params={params} />
      </Suspense>
    </main>
  );
}

async function EditSource({ params }: { params: PageProps<'/admin/sources/[id]'>['params'] }) {
  await requireRole('platform_admin');
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const source = await getSource(id.data);
  if (!source) notFound();
  const logs = await getSourceLogs(source.id);
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-ink">{source.title}</h1>
        <a href={source.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-teal hover:underline">
          {source.url}
        </a>
        <p className="font-mono text-xs text-ink/60">
          {source.status.replace('_', ' ')} · verified {source.lastVerifiedAt.slice(0, 10)} · due{' '}
          {source.nextVerificationDue.slice(0, 10)}
          {source.isStale ? ' · stale' : ''}
        </p>
      </header>
      {source.status !== 'retired' && (
        <AdminSection title="Re-verify">
          <p className="text-sm text-ink/70">
            Open the page and check it still says what every fact citing it says. If something changed, edit those facts
            first, then mark the source re-verified.
          </p>
          <VerifySourceForm sourceId={source.id} />
        </AdminSection>
      )}
      <AdminSection title="Edit details">
        <ActionForm action={saveSourceAction.bind(null, source.id)} submitLabel="Save source">
          <SourceFields source={source} />
        </ActionForm>
      </AdminSection>
      <AdminSection title="History">
        <VerificationHistory logs={logs} />
      </AdminSection>
    </>
  );
}
