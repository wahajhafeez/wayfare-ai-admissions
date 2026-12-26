import Link from 'next/link';
import type { JourneyStep } from '../journey';

const DOT = {
  done: 'border-transparent bg-status-ok-bg text-status-ok-fg',
  now: 'border-transparent bg-status-progress-bg text-status-progress-fg ring-4 ring-brass/20',
  todo: 'border-line bg-paper-deep text-ink/50',
} as const;

/** The five steps from profile to tasks, with where the student is now. */
export function JourneyStepper({ steps }: { steps: JourneyStep[] }) {
  return (
    <nav aria-label="Your journey">
      <ol className="grid gap-3 sm:grid-cols-5 sm:gap-2">
        {steps.map((s, i) => (
          <li key={s.key} className="relative">
            {/* Connector to the next step (desktop only). */}
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className={`absolute left-[calc(50%+1.25rem)] right-[calc(-50%+1.25rem)] top-4 hidden h-0.5 sm:block ${s.state === 'done' ? 'bg-status-ok-fg/50' : 'bg-line'}`}
              />
            )}
            <Link
              href={s.href}
              aria-current={s.state === 'now' ? 'step' : undefined}
              className="group flex items-center gap-3 rounded-lg p-2 transition hover:bg-teal-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40 sm:flex-col sm:gap-2 sm:text-center"
            >
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-full border-2 font-mono text-sm transition ${DOT[s.state]}`}
              >
                {s.state === 'done' ? (
                  <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
                    <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : (
                  s.number
                )}
              </span>
              <span className="flex flex-col">
                <span className={`text-sm font-medium ${s.state === 'todo' ? 'text-ink/60' : 'text-ink'}`}>
                  {s.title}
                  <span className="sr-only">
                    {s.state === 'done' ? ' (done)' : s.state === 'now' ? ' (do this now)' : ' (to do)'}
                  </span>
                </span>
                <span className="text-xs text-ink/60">{s.status}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
