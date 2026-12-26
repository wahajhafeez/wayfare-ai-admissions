import type { ConflictEntityType, ProgramDetail, Source } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { z } from 'zod';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusTag } from '@/components/ui/status-tag';
import { retireFactAction, saveFactAction, updateProgramAction, type FactPath } from '@/features/catalog/actions';
import { ActionForm } from '@/features/catalog/components/action-form';
import { AddPanel, AdminSection } from '@/features/catalog/components/admin-section';
import {
  DeadlineFields,
  LanguageRequirementFields,
  ProgramFields,
  RequirementFields,
} from '@/features/catalog/components/catalog-fields';
import { FlagConflictForm, ReactivateProgramForm } from '@/features/catalog/components/verification';
import { getProgram, listPortals, listSources, listUniversities } from '@/features/catalog/data';
import {
  DEADLINE_KIND_LABELS,
  INTAKE_LABELS,
  LANGUAGE_LABELS,
  PROGRAM_STATUS_TAGS,
  REQUIREMENT_KIND_LABELS,
  TEST_LABELS,
  formatTuition,
} from '@/features/catalog/labels';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Program · Admin' };

export default function ProgramPage({ params }: PageProps<'/admin/programs/[id]'>) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <Link href="/admin/programs" className="text-sm font-medium text-teal underline-offset-4 hover:underline">
        ← All programs
      </Link>
      <Suspense fallback={<p className="text-ink/60">Loading the program…</p>}>
        <Program params={params} />
      </Suspense>
    </main>
  );
}

async function Program({ params }: { params: PageProps<'/admin/programs/[id]'>['params'] }) {
  await requireRole('platform_admin');
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const program = await getProgram(id.data);
  if (!program) notFound();
  const [unis, portals, sources] = await Promise.all([listUniversities(), listPortals(), listSources()]);
  const tag = PROGRAM_STATUS_TAGS[program.status];

  return (
    <>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-3xl text-ink">{program.name}</h1>
          <StatusTag tone={tag.tone}>{tag.label}</StatusTag>
        </div>
        <p className="text-ink/80">
          <Link href={`/admin/universities/${program.university.id}`} className="hover:text-teal">
            {program.university.name}
          </Link>{' '}
          · {program.university.city}, {program.university.countryCode}
        </p>
        <SourceBadge source={program.source} />
        <details>
          <summary className="cursor-pointer text-sm text-teal">Flag a conflict about this program</summary>
          <div className="mt-3 rounded-xl border border-line bg-surface-strong p-4">
            <FlagConflictForm entityType="program" entityId={program.id} source={program.source} sources={sources.data} />
          </div>
        </details>
      </header>

      {program.status === 'needs_reverification' && <ReactivateProgramForm programId={program.id} />}

      <Overview program={program} />

      <FactSection
        title="Requirements"
        kind="requirements"
        entityType="requirement"
        sources={sources.data}
        programId={program.id}
        empty="No requirements recorded. Matching treats a program without requirements as uncertain."
        addForm={<RequirementFields sources={sources.data} />}
        items={program.requirements.map((r) => ({
          id: r.id,
          source: r.source,
          body: (
            <>
              <p className="font-mono text-xs text-brass">
                {REQUIREMENT_KIND_LABELS[r.kind]}
                {r.isMandatory ? '' : ' · optional'}
              </p>
              <p className="whitespace-pre-line text-ink">{r.description}</p>
            </>
          ),
          editForm: <RequirementFields requirement={r} sources={sources.data} />,
        }))}
      />

      <FactSection
        title="English requirements"
        kind="language-requirements"
        entityType="language_requirement"
        sources={sources.data}
        programId={program.id}
        empty="No English requirement recorded."
        addForm={<LanguageRequirementFields sources={sources.data} />}
        items={program.languageRequirements.map((l) => ({
          id: l.id,
          source: l.source,
          body: (
            <>
              <p className="font-mono text-sm text-ink">
                {TEST_LABELS[l.test]} · overall {l.minOverall}
                {l.minSubscores
                  ? ` · ${Object.entries(l.minSubscores)
                      .map(([k, v]) => `${k} ${v}`)
                      .join(', ')}`
                  : ''}
              </p>
              {l.waiverConditions && <p className="text-sm text-ink/80">Waiver: {l.waiverConditions}</p>}
            </>
          ),
          editForm: <LanguageRequirementFields requirement={l} sources={sources.data} />,
        }))}
      />

      <FactSection
        title="Deadlines"
        kind="deadlines"
        entityType="deadline"
        sources={sources.data}
        programId={program.id}
        empty="No deadlines recorded."
        addForm={<DeadlineFields sources={sources.data} countryCode={program.university.countryCode} />}
        items={program.deadlines.map((d) => ({
          id: d.id,
          source: d.source,
          body: (
            <p className="font-mono text-sm text-ink">
              {DEADLINE_KIND_LABELS[d.kind]} · {INTAKE_LABELS[d.intakeSeason]} {d.intakeYear} · due {d.dueOn} ({d.timezone})
              {d.appliesTo ? ` · ${d.appliesTo}` : ''}
            </p>
          ),
          editForm: <DeadlineFields deadline={d} sources={sources.data} countryCode={program.university.countryCode} />,
        }))}
      />

      <AdminSection title="Edit program">
        <ActionForm action={updateProgramAction.bind(null, program.id)} submitLabel="Save program">
          <ProgramFields program={program} universities={unis.data} portals={portals} sources={sources.data} />
        </ActionForm>
      </AdminSection>
    </>
  );
}

function Overview({ program }: { program: ProgramDetail }) {
  const rows: [string, ReactNode][] = [
    ['Degree', `${program.degreeLevel} · ${program.field}`],
    ['Taught in', program.languagesOfInstruction.map((l) => LANGUAGE_LABELS[l]).join(', ')],
    ['Intakes', program.intakeSeasons.map((s) => INTAKE_LABELS[s]).join(', ')],
    ['Duration', program.durationMonths ? `${program.durationMonths} months` : 'Not stated'],
    ['ECTS', program.ects ?? 'Not stated'],
    ['Tuition', `${formatTuition(program)}${program.tuitionAppliesTo ? ` (${program.tuitionAppliesTo})` : ''}`],
    ['Applies via', program.portal?.name ?? 'University’s usual portal'],
    [
      'Program page',
      <a key="url" href={program.programUrl} target="_blank" rel="noopener noreferrer" className="break-all text-teal hover:underline">
        {program.programUrl}
      </a>,
    ],
  ];
  return (
    <AdminSection title="Overview">
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[10rem_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-mono text-xs uppercase tracking-wide text-ink/60 sm:pt-0.5">{k}</dt>
            <dd className="text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </AdminSection>
  );
}

function FactSection({
  title,
  kind,
  entityType,
  sources,
  programId,
  items,
  empty,
  addForm,
}: {
  title: string;
  kind: FactPath;
  entityType: ConflictEntityType;
  sources: Source[];
  programId: string;
  items: { id: string; source: ProgramDetail['source']; body: ReactNode; editForm: ReactNode }[];
  empty: string;
  addForm: ReactNode;
}) {
  return (
    <AdminSection title={title}>
      {items.length === 0 ? (
        <p className="text-ink/70">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-2 py-3">
              {item.body}
              <SourceBadge source={item.source} />
              <details>
                <summary className="cursor-pointer text-sm text-teal">Edit, retire or flag a conflict</summary>
                <div className="mt-3 flex flex-col gap-4">
                  <ActionForm action={saveFactAction.bind(null, kind, programId, item.id)} submitLabel="Save" variant="secondary">
                    {item.editForm}
                  </ActionForm>
                  <ActionForm
                    action={retireFactAction.bind(null, kind, programId, item.id)}
                    submitLabel="Retire this entry"
                    successMessage="Retired."
                    variant="secondary"
                  />
                  <div className="border-t border-line pt-3">
                    <p className="mb-2 text-sm font-medium text-ink">Another source says something different?</p>
                    <FlagConflictForm entityType={entityType} entityId={item.id} source={item.source} sources={sources} />
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      <AddPanel label={`+ Add ${title.toLowerCase().replace(/s$/, '')}`}>
        <ActionForm action={saveFactAction.bind(null, kind, programId, null)} submitLabel="Add" successMessage="Added." resetOnSuccess>
          {addForm}
        </ActionForm>
      </AddPanel>
    </AdminSection>
  );
}
