import Link from 'next/link';
import { Suspense } from 'react';
import { requireRole } from '@/lib/auth/current-user';
import { getJourney } from '../data';
import { nextFrom, type JourneyStepKey } from '../journey';

/**
 * "What's next" at the bottom of a student page, so no page is a dead end. Streams in on its own
 * (it reads the session) and renders nothing when there is nowhere further to point.
 */
export function NextStep({ page }: { page: JourneyStepKey }) {
  return (
    <Suspense fallback={null}>
      <NextStepBar page={page} />
    </Suspense>
  );
}

async function NextStepBar({ page }: { page: JourneyStepKey }) {
  await requireRole('student'); // the journey is a student's; anyone else gets the page's own 404
  const { steps } = await getJourney();
  const next = nextFrom(steps, page);
  if (!next) return null;
  return (
    <aside
      aria-label="Next step"
      className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal/30 bg-white p-4 shadow-sm"
    >
      <div>
        <p className="font-mono text-xs uppercase tracking-wide text-brass">
          Next · step {next.number} of {steps.length}
        </p>
        <p className="font-medium text-ink">{next.title}</p>
        <p className="text-sm text-ink/70">{next.hint}</p>
      </div>
      <Link
        href={next.href}
        className="rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-white transition hover:bg-teal-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40"
      >
        {next.cta} →
      </Link>
    </aside>
  );
}
