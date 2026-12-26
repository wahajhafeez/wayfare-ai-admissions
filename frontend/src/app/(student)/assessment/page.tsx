import { formatMoney } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { StatusTag } from '@/components/ui/status-tag';
import { BuyAssessmentForm } from '@/features/billing/components/billing-forms';
import { getAssessment } from '@/features/billing/data';
import { requireRole } from '@/lib/auth/current-user';
import { NextStep } from '@/features/journey/components/next-step';

export const metadata: Metadata = { title: 'Assessment' };

export default function AssessmentPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl text-ink">Your verified plan</h1>
        <p className="text-sm text-ink/70">
          A one-time assessment turns your shortlist into a dated plan. It does not guarantee admission, a scholarship or a
          visa — it tells you what to do, when, and where each fact comes from.
        </p>
      </header>
      <Suspense fallback={<p className="text-ink/60">Loading…</p>}>
        <Assessment />
      </Suspense>
      <NextStep page="plan" />
    </main>
  );
}

async function Assessment() {
  await requireRole('student');
  const a = await getAssessment();
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface-strong p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display text-2xl text-ink">{formatMoney(a.price)}</p>
        {a.testMode && <StatusTag tone="progress">Test mode — no real money moves</StatusTag>}
      </div>
      <ul className="list-disc pl-5 text-ink/80">
        {a.includes.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
      {a.hasAssessment ? (
        <div className="flex flex-wrap items-center gap-3">
          <StatusTag tone="ok">You have the assessment</StatusTag>
          <Link href="/roadmap" className="text-sm font-medium text-teal hover:underline">
            Open my roadmap →
          </Link>
        </div>
      ) : a.pendingPayment?.checkoutUrl ? (
        <Link
          href={a.pendingPayment.checkoutUrl}
          className="self-start rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-on-teal hover:bg-teal-strong"
        >
          Continue your checkout
        </Link>
      ) : (
        <BuyAssessmentForm idempotencyKey={crypto.randomUUID()} label={`Get my plan — ${formatMoney(a.price)}`} />
      )}
    </section>
  );
}
