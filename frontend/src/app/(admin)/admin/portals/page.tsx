import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SourceBadge } from '@/components/ui/source-badge';
import { savePortalAction } from '@/features/catalog/actions';
import { ActionForm } from '@/features/catalog/components/action-form';
import { AddPanel, AdminSection } from '@/features/catalog/components/admin-section';
import { PortalFields } from '@/features/catalog/components/catalog-fields';
import { listPortals, listSources } from '@/features/catalog/data';
import { PORTAL_TYPE_LABELS } from '@/features/catalog/labels';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Portals · Admin' };

export default function PortalsPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-ink">Application portals</h1>
        <p className="text-ink/80">Where students apply: Uni-Assist, Studielink or a university’s own portal.</p>
      </header>
      <Suspense fallback={<p className="text-ink/60">Loading portals…</p>}>
        <Portals />
      </Suspense>
    </main>
  );
}

async function Portals() {
  await requireRole('platform_admin');
  const [portals, sources] = await Promise.all([listPortals(), listSources()]);
  return (
    <>
      <AddPanel label="+ Add a portal">
        <ActionForm action={savePortalAction.bind(null, null)} submitLabel="Add portal" successMessage="Portal added." resetOnSuccess>
          <PortalFields sources={sources.data} />
        </ActionForm>
      </AddPanel>
      <AdminSection title="Portals">
        {portals.length === 0 ? (
          <p className="text-ink/70">No portals yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {portals.map((p) => (
              <li key={p.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-baseline gap-2">
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-medium text-ink hover:text-teal">
                    {p.name}
                  </a>
                  <span className="font-mono text-xs text-ink/60">{PORTAL_TYPE_LABELS[p.type]}</span>
                </div>
                <SourceBadge source={p.source} />
                <details>
                  <summary className="cursor-pointer text-sm text-teal">Edit</summary>
                  <div className="mt-3">
                    <ActionForm action={savePortalAction.bind(null, p.id)} submitLabel="Save portal" variant="secondary">
                      <PortalFields portal={p} sources={sources.data} />
                    </ActionForm>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
    </>
  );
}
