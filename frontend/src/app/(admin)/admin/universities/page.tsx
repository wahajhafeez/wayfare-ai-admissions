import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { saveUniversityAction } from '@/features/catalog/actions';
import { ActionForm } from '@/features/catalog/components/action-form';
import { AddPanel, AdminSection } from '@/features/catalog/components/admin-section';
import { Pager, pickCursor } from '@/features/catalog/components/pager';
import { UniversityFields } from '@/features/catalog/components/catalog-fields';
import { listCountries, listPortals, listUniversities } from '@/features/catalog/data';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Universities · Admin' };

export default function UniversitiesPage({ searchParams }: PageProps<'/admin/universities'>) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="font-display text-3xl text-ink">Universities</h1>
      <Suspense fallback={<p className="text-ink/60">Loading universities…</p>}>
        <Universities searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Universities({ searchParams }: { searchParams: PageProps<'/admin/universities'>['searchParams'] }) {
  await requireRole('platform_admin');
  const sp = await searchParams;
  const raw = sp.country;
  const country = raw === 'DE' || raw === 'NL' ? raw : undefined;
  const cursor = pickCursor(sp.cursor);
  const [countries, portals, unis] = await Promise.all([listCountries(), listPortals(), listUniversities(country, cursor)]);
  const pageHref = (c: string | undefined) => {
    const q = new URLSearchParams();
    if (country) q.set('country', country);
    if (c) q.set('cursor', c);
    return q.size ? `/admin/universities?${q}` : '/admin/universities';
  };
  return (
    <>
      <AddPanel label="+ Add a university">
        <ActionForm action={saveUniversityAction.bind(null, null)} submitLabel="Add university" successMessage="University added." resetOnSuccess>
          <UniversityFields countries={countries} portals={portals} />
        </ActionForm>
      </AddPanel>
      <AdminSection
        title="Universities"
        aside={
          <nav aria-label="Filter by country" className="flex gap-3 text-sm">
            {[{ code: undefined, name: 'All' }, ...countries].map((c) => (
              <Link
                key={c.code ?? 'all'}
                href={c.code ? `/admin/universities?country=${c.code}` : '/admin/universities'}
                aria-current={country === c.code ? 'page' : undefined}
                className={country === c.code ? 'font-medium text-ink' : 'text-teal hover:underline'}
              >
                {c.name}
              </Link>
            ))}
          </nav>
        }
      >
        {unis.data.length === 0 ? (
          <p className="text-ink/70">No universities yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {unis.data.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <Link href={`/admin/universities/${u.id}`} className="font-medium text-ink hover:text-teal">
                    {u.name}
                  </Link>
                  <p className="text-sm text-ink/70">
                    {u.city}, {u.country.name}
                    {u.defaultPortal ? ` · applies via ${u.defaultPortal.name}` : ''}
                  </p>
                </div>
                <span className="font-mono text-xs text-ink/60">
                  {u.programCount} program{u.programCount === 1 ? '' : 's'}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Pager cursor={cursor} nextCursor={unis.nextCursor} shown={unis.data.length} href={pageHref} />
      </AdminSection>
    </>
  );
}
