import { MATCH_DISCLAIMER } from '@wayfare/shared';
import Link from 'next/link';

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
  'rounded-md bg-white px-5 py-3 text-sm font-medium text-teal-strong transition hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70';

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4">
        <span className="font-serif text-2xl text-ink">Wayfare</span>
        <Link href="/sign-in" className="rounded-md border border-line bg-white px-4 py-2 text-sm font-medium text-ink transition hover:bg-paper-deep">
          Sign in
        </Link>
      </header>

      <main className="flex flex-1 flex-col gap-12 pb-16">
        <section className="mx-auto w-full max-w-5xl px-4">
          <div className="rounded-3xl bg-teal px-6 py-12 text-white shadow-sm sm:px-12 sm:py-16">
            <p className="font-mono text-xs uppercase tracking-wide text-white/70">Pakistan → Germany and the Netherlands</p>
            <h1 className="mt-3 max-w-2xl font-serif text-4xl leading-tight sm:text-5xl">Your admissions journey, mapped.</h1>
            <p className="mt-4 max-w-xl text-lg text-white/90">
              Know where you stand against each program’s real requirements, and exactly what to do next, from HEC attestation to
              the application deadline.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/sign-up" className={primary}>
                Create your account →
              </Link>
              <Link
                href="/sign-in"
                className="rounded-md border border-white/40 px-5 py-3 text-sm font-medium text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                I already have an account
              </Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="how" className="mx-auto w-full max-w-5xl px-4">
          <h2 id="how" className="font-serif text-2xl text-ink">
            How it works
          </h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-3">
            {STEPS.map(([n, title, text]) => (
              <li key={n} className="rounded-xl border border-line bg-white p-5">
                <span className="flex size-8 items-center justify-center rounded-full bg-brass/15 font-mono text-sm text-ink">{n}</span>
                <p className="mt-3 font-medium text-ink">{title}</p>
                <p className="mt-1 text-sm text-ink/70">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="why" className="mx-auto w-full max-w-5xl px-4">
          <h2 id="why" className="font-serif text-2xl text-ink">
            What you can rely on
          </h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-3">
            {PROMISES.map(([title, text]) => (
              <li key={title} className="rounded-xl border border-line bg-white p-5">
                <p className="font-medium text-ink">{title}</p>
                <p className="mt-1 text-sm text-ink/70">{text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 max-w-3xl text-sm text-ink/70">{MATCH_DISCLAIMER}</p>
        </section>
      </main>
    </div>
  );
}
