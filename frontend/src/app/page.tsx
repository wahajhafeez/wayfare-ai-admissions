import { MATCH_DISCLAIMER } from '@wayfare/shared';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ui/theme-toggle';

// Public landing page. Every line here describes what the app does; nothing promises an outcome
// (product rule 1) and no program, fee or deadline is quoted (product rule 2).

const STEPS = [
  ['1', 'Tell us your plans', 'Your degree, grades as your documents state them, and your English test.'],
  ['2', 'See what fits, and why', 'Each requirement is marked met, not met yet or uncertain, with the official page it came from.'],
  ['3', 'Get your plan', 'A week-by-week roadmap with your attestation steps and the tasks to tick off.'],
] as const;

const PROMISES = [
  ['Checked on official pages', 'Every requirement and deadline links to its source and shows when it was last verified.'],
  ['Honest about what it doesn’t know', 'When a rule can’t be checked for you, Wayfare says “uncertain” and tells you why.'],
  ['Your documents stay yours', 'Files go to private storage. Nothing is read by AI without your consent, and you can check and correct what it reads.'],
] as const;

const primary =
  'rounded-lg border border-teal bg-teal px-5 py-3 text-sm font-medium text-on-teal transition hover:border-teal-strong hover:bg-teal-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40';
const quiet =
  'rounded-lg border border-line-strong bg-paper-deep px-5 py-3 text-sm font-medium text-ink transition hover:bg-teal-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40';

export default function Home() {
  return (
    <div className="flex flex-1 flex-col p-2.5 md:p-4">
      <header className="glass mx-auto flex w-full max-w-5xl items-center justify-between rounded-[14px] px-4 py-2">
        <span className="font-display text-lg font-bold tracking-[-0.03em] text-ink">Wayfare</span>
        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <Link
            href="/sign-in"
            className="rounded-lg border border-line-strong bg-paper-deep px-4 py-2 text-sm font-medium text-ink transition hover:bg-teal-tint"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 pb-16 pt-10 sm:pt-16">
        <section className="flex max-w-2xl flex-col gap-5 px-2 sm:px-4">
          <p className="font-mono text-xs uppercase tracking-wide text-brass">Pakistan → Germany and the Netherlands</p>
          <h1 className="font-display text-4xl leading-[1.1] text-ink sm:text-5xl sm:tracking-[-0.035em]">
            Your admissions journey, mapped.
          </h1>
          <p className="max-w-xl text-lg text-ink-soft">
            Know where you stand against each program’s real requirements, and exactly what to do next, from HEC attestation to the
            application deadline.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/sign-up" className={primary}>
              Create your account →
            </Link>
            <Link href="/sign-in" className={quiet}>
              I already have an account
            </Link>
          </div>
        </section>

        <section aria-labelledby="how" className="glass flex flex-col gap-4 rounded-xl p-5 sm:p-6">
          <h2 id="how" className="font-display text-2xl text-ink">
            How it works
          </h2>
          <ol className="grid gap-4 sm:grid-cols-3">
            {STEPS.map(([n, title, text]) => (
              <li key={n} className="rounded-xl border border-line bg-surface-strong p-5 shadow-sm">
                <span className="grid size-8 place-items-center rounded-full bg-status-progress-bg font-mono text-sm text-status-progress-fg">{n}</span>
                <p className="mt-3 font-medium text-ink">{title}</p>
                <p className="mt-1 text-sm text-ink-soft">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="why" className="glass flex flex-col gap-4 rounded-xl p-5 sm:p-6">
          <h2 id="why" className="font-display text-2xl text-ink">
            What you can rely on
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {PROMISES.map(([title, text]) => (
              <li key={title} className="rounded-xl border border-line bg-surface-strong p-5 shadow-sm">
                <p className="font-medium text-ink">{title}</p>
                <p className="mt-1 text-sm text-ink-soft">{text}</p>
              </li>
            ))}
          </ul>
          <p className="max-w-3xl border-t border-line pt-4 text-sm text-ink-soft">{MATCH_DISCLAIMER}</p>
        </section>
      </main>
    </div>
  );
}
