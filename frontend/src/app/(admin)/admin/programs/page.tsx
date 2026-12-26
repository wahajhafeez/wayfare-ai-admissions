import { PROGRAM_STATUSES } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusTag } from '@/components/ui/status-tag';
import { AdminSection } from '@/features/catalog/components/admin-section';
import { Pager, pickCursor } from '@/features/catalog/components/pager';
import { listPrograms } from '@/features/catalog/data';
import { PROGRAM_STATUS_TAGS } from '@/features/catalog/labels';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Programs · Admin' };

export default function ProgramsPage({ searchParams }: PageProps<'/admin/programs'>) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl text-ink">Programs</h1>
        <Link href="/admin/programs/new" className="rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-on-teal hover:bg-teal-strong">
          + Add a program
        </Link>
      </header>
      <Suspense fallback={<p className="text-ink/60">Loading programs…</p>}>
        <Programs searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.find((a) => a === value);

async function Programs({ searchParams }: { searchParams: PageProps<'/admin/programs'>['searchParams'] }) {
  await requireRole('platform_admin');
  const sp = await searchParams;
  const country = pick(sp.country, ['DE', 'NL'] as const);
  const status = pick(sp.status, PROGRAM_STATUSES);
  const cursor = pickCursor(sp.cursor);
  const { data: items, nextCursor } = await listPrograms({ country, status, cursor });
  // A filter change starts from the first page again (no cursor).
  const href = (next: { country?: string | undefined; status?: string | undefined; cursor?: string | undefined }) => {
    const q = new URLSearchParams(Object.entries({ country, status, ...next }).filter((e): e is [string, string] => !!e[1]));
    return q.size ? `/admin/programs?${q}` : '/admin/programs';
  };
  const filter = (label: string, to: string, active: boolean) => (
    <Link key={label} href={to} aria-current={active ? 'page' : undefined} className={active ? 'font-medium text-ink' : 'text-teal hover:underline'}>
      {label}
    </Link>
  );

  return (
    <AdminSection
      title="Catalog"
      aside={
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {filter('All countries', href({ country: undefined }), !country)}
          {filter('Germany', href({ country: 'DE' }), country === 'DE')}
          {filter('Netherlands', href({ country: 'NL' }), country === 'NL')}
          <span aria-hidden className="text-line">|</span>
          {filter('Any status', href({ status: undefined }), !status)}
          {PROGRAM_STATUSES.map((s) => filter(PROGRAM_STATUS_TAGS[s].label, href({ status: s }), status === s))}
        </div>
      }
    >
      {items.length === 0 ? (
        <p className="text-ink/70">No programs match. Add one from its university’s official page.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {items.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link href={`/admin/programs/${p.id}`} className="font-medium text-ink hover:text-teal">
                    {p.name}
                  </Link>
                  <p className="text-sm text-ink/70">
                    {p.university.name} · {p.university.city}, {p.university.countryCode}
                  </p>
                </div>
                <StatusTag tone={PROGRAM_STATUS_TAGS[p.status].tone}>{PROGRAM_STATUS_TAGS[p.status].label}</StatusTag>
              </div>
              <SourceBadge source={p.source} />
            </li>
          ))}
        </ul>
      )}
      <Pager cursor={cursor} nextCursor={nextCursor} shown={items.length} href={(c) => href({ cursor: c })} />
    </AdminSection>
  );
}
