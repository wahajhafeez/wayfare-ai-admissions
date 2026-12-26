import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { createProgramAction } from '@/features/catalog/actions';
import { ActionForm } from '@/features/catalog/components/action-form';
import { AdminSection } from '@/features/catalog/components/admin-section';
import { ProgramFields } from '@/features/catalog/components/catalog-fields';
import { listPortals, listSources, listUniversities } from '@/features/catalog/data';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'New program · Admin' };

export default function NewProgramPage({ searchParams }: PageProps<'/admin/programs/new'>) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      <Link href="/admin/programs" className="text-sm font-medium text-teal underline-offset-4 hover:underline">
        ← All programs
      </Link>
      <h1 className="font-display text-3xl text-ink">Add a program</h1>
      <Suspense fallback={<p className="text-ink/60">Loading…</p>}>
        <NewProgram searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NewProgram({ searchParams }: { searchParams: PageProps<'/admin/programs/new'>['searchParams'] }) {
  await requireRole('platform_admin');
  const universityId = (await searchParams).universityId;
  const [unis, portals, sources] = await Promise.all([listUniversities(), listPortals(), listSources()]);
  if (unis.data.length === 0 || sources.data.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-surface-strong p-5 text-ink">
        First add {unis.data.length === 0 ? <Link href="/admin/universities" className="text-teal underline">a university</Link> : null}
        {unis.data.length === 0 && sources.data.length === 0 ? ' and ' : null}
        {sources.data.length === 0 ? <Link href="/admin/sources" className="text-teal underline">the official source page</Link> : null}.
      </p>
    );
  }
  return (
    <AdminSection title="Program">
      <p className="text-sm text-ink/70">
        Enter only what the official page says. Requirements, English scores and deadlines are added on the next screen,
        each with its own source.
      </p>
      <ActionForm action={createProgramAction} submitLabel="Create program">
        <ProgramFields
          universities={unis.data}
          portals={portals}
          sources={sources.data}
          universityId={typeof universityId === 'string' ? universityId : undefined}
        />
      </ActionForm>
    </AdminSection>
  );
}
