import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { StatusTag } from '@/components/ui/status-tag';
import { saveUniversityAction } from '@/features/catalog/actions';
import { ActionForm } from '@/features/catalog/components/action-form';
import { AdminSection } from '@/features/catalog/components/admin-section';
import { UniversityFields } from '@/features/catalog/components/catalog-fields';
import { getUniversity, listCountries, listPortals, listPrograms } from '@/features/catalog/data';
import { PROGRAM_STATUS_TAGS } from '@/features/catalog/labels';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'University · Admin' };

export default function UniversityPage({ params }: PageProps<'/admin/universities/[id]'>) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <Link href="/admin/universities" className="text-sm font-medium text-teal underline-offset-4 hover:underline">
        ← All universities
      </Link>
      <Suspense fallback={<p className="text-ink/60">Loading…</p>}>
        <University params={params} />
      </Suspense>
    </main>
  );
}

async function University({ params }: { params: PageProps<'/admin/universities/[id]'>['params'] }) {
  await requireRole('platform_admin');
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const university = await getUniversity(id.data);
  if (!university) notFound();
  const [countries, portals, programs] = await Promise.all([
    listCountries(),
    listPortals(),
    listPrograms({ universityId: university.id }),
  ]);
  return (
    <>
      <header>
        <h1 className="font-display text-3xl text-ink">{university.name}</h1>
        <p className="text-ink/70">
          {university.city}, {university.country.name}
        </p>
      </header>
      <AdminSection
        title="Programs"
        aside={
          <Link href={`/admin/programs/new?universityId=${university.id}`} className="text-sm font-medium text-teal hover:underline">
            + Add a program
          </Link>
        }
      >
        {programs.data.length === 0 ? (
          <p className="text-ink/70">No programs yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {programs.data.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-3">
                <Link href={`/admin/programs/${p.id}`} className="font-medium text-ink hover:text-teal">
                  {p.name}
                </Link>
                <StatusTag tone={PROGRAM_STATUS_TAGS[p.status].tone}>{PROGRAM_STATUS_TAGS[p.status].label}</StatusTag>
              </li>
            ))}
          </ul>
        )}
      </AdminSection>
      <AdminSection title="Edit university">
        <ActionForm action={saveUniversityAction.bind(null, university.id)} submitLabel="Save university">
          <UniversityFields university={university} countries={countries} portals={portals} />
        </ActionForm>
      </AdminSection>
    </>
  );
}
