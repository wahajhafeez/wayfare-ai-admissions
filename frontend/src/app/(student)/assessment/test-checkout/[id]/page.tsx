import { formatMoney } from '@wayfare/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { CompleteTestPaymentButton } from '@/features/billing/components/billing-forms';
import { getAssessment } from '@/features/billing/data';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Test checkout' };

/** Development provider only (ADR-019). With a real provider the API never links here. */
export default function TestCheckoutPage(props: PageProps<'/assessment/test-checkout/[id]'>) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-8">
      <h1 className="font-display text-3xl text-ink">Test checkout</h1>
      <Suspense fallback={<p className="text-ink/60">Loading…</p>}>
        <Checkout params={props.params} />
      </Suspense>
    </main>
  );
}

async function Checkout({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRole('student');
  const a = await getAssessment();
  if (!a.testMode) notFound();
  if (a.hasAssessment) {
    return (
      <p className="rounded-xl border border-line bg-surface-strong p-5 text-ink">
        Already paid.{' '}
        <Link href="/roadmap" className="font-medium text-teal hover:underline">
          Open my roadmap →
        </Link>
      </p>
    );
  }
  if (a.pendingPayment?.id !== id) notFound();
  return (
    <section className="flex flex-col gap-4 rounded-xl border-2 border-dashed border-brass bg-surface-strong p-5">
      <p className="font-mono text-xs uppercase tracking-wide text-ink/70">TEST payment — no money moves</p>
      <p className="text-ink">
        One-time assessment · <span className="font-medium">{formatMoney(a.pendingPayment.amount)}</span>
      </p>
      <p className="text-sm text-ink/70">
        This page stands in for the payment provider while it is being chosen. Confirming marks the payment as paid in
        your local database only.
      </p>
      <CompleteTestPaymentButton paymentId={id} />
    </section>
  );
}
