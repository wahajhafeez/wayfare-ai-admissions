import { MATCH_DISCLAIMER } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { SourceBadge } from '@/components/ui/source-badge';
import { StatusTag } from '@/components/ui/status-tag';
import { DEADLINE_KIND_LABELS, INTAKE_LABELS, LANGUAGE_LABELS, formatTuition } from '@/features/catalog/labels';
import { ShortlistButton } from '@/features/matching/components/shortlist-button';
import { getMatch } from '@/features/matching/data';
import { BUCKET_LABELS, VERDICT_TAGS } from '@/features/matching/labels';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Program match' };

export default function MatchPage({ params }: PageProps<'/matches/[id]'>) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <Link href="/matches" className="text-sm font-medium text-teal underline-offset-4 hover:underline">
        ← All matches
      </Link>
      <Suspense fallback={<p className="text-ink/60">Checking requirements…</p>}>
        <Match params={params} />
      </Suspense>
      <p className="border-t border-line pt-3 text-sm text-ink/70">{MATCH_DISCLAIMER}</p>
    </main>
  );
}

async function Match({ params }: { params: PageProps<'/matches/[id]'>['params'] }) {
  await requireRole('student');
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const m = await getMatch(id.data);
  if (!m) notFound();
  const p = m.detail;
  const bucket = BUCKET_LABELS[m.bucket];
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl text-ink">{p.name}</h1>
        <p className="text-ink/80">
          {p.university.name} · {p.university.city}, {p.university.countryCode}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <StatusTag tone={bucket.tone}>{bucket.title}</StatusTag>
          <ShortlistButton programId={p.id} shortlisted={m.shortlisted} />
        </div>
      </header>

      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface-strong p-5">
        <h2 className="font-display text-xl text-ink">How you compare</h2>
        {m.items.length === 0 && <p className="text-ink/70">No requirements verified for this program yet.</p>}
        <ul className="flex flex-col divide-y divide-line">
          {m.items.map((item) => (
            <li key={item.key} className="flex flex-col gap-1.5 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-medium text-ink">
                  {item.label}
                  {item.isMandatory ? '' : ' (optional)'}
                </p>
                <StatusTag tone={VERDICT_TAGS[item.verdict].tone}>{VERDICT_TAGS[item.verdict].label}</StatusTag>
              </div>
              <p className="text-sm text-ink/80">{item.reason}</p>
              <SourceBadge source={item.source} />
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface-strong p-5">
        <h2 className="font-display text-xl text-ink">Deadlines</h2>
        {p.deadlines.length === 0 ? (
          <p className="text-ink/70">No verified deadlines yet — check the program page.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {p.deadlines.map((d) => (
              <li key={d.id} className="flex flex-col gap-1">
                <p className="font-mono text-sm text-ink">
                  {DEADLINE_KIND_LABELS[d.kind]} · {INTAKE_LABELS[d.intakeSeason]} {d.intakeYear} · {d.dueOn} ({d.timezone})
                  {d.appliesTo ? ` · ${d.appliesTo}` : ''}
                </p>
                <SourceBadge source={d.source} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-xl border border-line bg-surface-strong p-5 text-sm text-ink">
        <h2 className="font-display text-xl">About the program</h2>
        <p>Taught in {p.languagesOfInstruction.map((l) => LANGUAGE_LABELS[l]).join(', ')}</p>
        <p>Tuition: {formatTuition(p)}{p.tuitionAppliesTo ? ` (${p.tuitionAppliesTo})` : ''}</p>
        {p.portal && <p>Apply via {p.portal.name}</p>}
        <a href={p.programUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-teal hover:underline">
          Official program page →
        </a>
        <SourceBadge source={p.source} />
      </section>
    </>
  );
}
