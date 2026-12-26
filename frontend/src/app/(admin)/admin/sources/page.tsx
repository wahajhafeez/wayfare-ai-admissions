import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { StatusTag } from '@/components/ui/status-tag';
import { saveSourceAction } from '@/features/catalog/actions';
import { ActionForm } from '@/features/catalog/components/action-form';
import { AddPanel, AdminSection } from '@/features/catalog/components/admin-section';
import { Pager, pickCursor } from '@/features/catalog/components/pager';
import { SourceFields } from '@/features/catalog/components/catalog-fields';
import { listSources } from '@/features/catalog/data';
import { SOURCE_TYPE_LABELS } from '@/features/catalog/labels';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Sources · Admin' };

export default function SourcesPage({ searchParams }: PageProps<'/admin/sources'>) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-ink">Sources</h1>
        <p className="text-ink/80">
          One row per official page. Facts cite a source; when the page is due for re-verification, every fact citing it
          shows as stale until you check it again.
        </p>
      </header>
      <Suspense fallback={<p className="text-ink/60">Loading sources…</p>}>
        <Sources searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Sources({ searchParams }: { searchParams: PageProps<'/admin/sources'>['searchParams'] }) {
  await requireRole('platform_admin');
  const sp = await searchParams;
  const staleOnly = sp.stale === 'true';
  const cursor = pickCursor(sp.cursor);
  const { data: items, nextCursor } = await listSources(staleOnly ? 'true' : undefined, cursor);
  const pageHref = (c: string | undefined) => {
    const q = new URLSearchParams();
    if (staleOnly) q.set('stale', 'true');
    if (c) q.set('cursor', c);
    return q.size ? `/admin/sources?${q}` : '/admin/sources';
  };
  return (
    <>
      <AddPanel label="+ Add a source">
        <ActionForm action={saveSourceAction.bind(null, null)} submitLabel="Add source" successMessage="Source added." resetOnSuccess>
          <SourceFields />
        </ActionForm>
      </AddPanel>
      <AdminSection
        title={staleOnly ? 'Stale or flagged sources' : 'All sources'}
        aside={
          <Link href={staleOnly ? '/admin/sources' : '/admin/sources?stale=true'} className="text-sm font-medium text-teal hover:underline">
            {staleOnly ? 'Show all' : 'Show only stale'}
          </Link>
        }
      >
        {items.length === 0 ? (
          <p className="text-ink/70">{staleOnly ? 'Nothing is stale.' : 'No sources yet. Add the official page you checked.'}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {items.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/admin/sources/${s.id}`} className="font-medium text-ink hover:text-teal">
                    {s.title}
                  </Link>
                  <p className="truncate text-sm text-ink/70" title={s.url}>
                    {s.publisher} · {s.url}
                  </p>
                  <p className="font-mono text-xs text-ink/60">
                    {SOURCE_TYPE_LABELS[s.type]} · verified {s.lastVerifiedAt.slice(0, 10)} · due {s.nextVerificationDue.slice(0, 10)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {s.status !== 'active' && <StatusTag tone="attention">{s.status.replace('_', ' ')}</StatusTag>}
                  {s.status === 'active' && (s.isStale ? <StatusTag tone="attention">Stale</StatusTag> : <StatusTag tone="ok">Fresh</StatusTag>)}
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pager cursor={cursor} nextCursor={nextCursor} shown={items.length} href={pageHref} />
      </AdminSection>
    </>
  );
}
