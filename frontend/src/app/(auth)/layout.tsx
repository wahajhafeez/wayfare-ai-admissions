import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeToggle } from '@/components/ui/theme-toggle';

const POINTS = [
  'See which verified programs fit your profile, and why',
  'A checklist of your attestation steps, with official sources',
  'A week-by-week plan you can tick off',
] as const;

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col p-2.5 md:p-4">
      <header className="glass flex items-center justify-between rounded-[14px] px-4 py-2">
        <Link href="/" className="font-display text-lg font-bold tracking-[-0.03em] text-ink">
          Wayfare
        </Link>
        <ThemeToggle />
      </header>
      <div className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-6 py-8 md:grid-cols-2 md:py-14">
        <aside className="glass relative hidden overflow-hidden rounded-xl p-10 md:block">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-[radial-gradient(circle,var(--teal-tint),transparent_70%)]"
          />
          <p className="font-display text-3xl leading-snug text-ink">Your admissions journey, mapped.</p>
          <ul className="mt-6 flex flex-col gap-3 text-ink-soft">
            {POINTS.map((p) => (
              <li key={p} className="flex gap-3">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-teal" />
                {p}
              </li>
            ))}
          </ul>
          <p className="mt-8 border-t border-line pt-4 text-sm text-ink-soft">
            Wayfare never predicts or guarantees admission. The university decides.
          </p>
        </aside>
        <div className="flex flex-col items-center">
          <main className="glass-strong w-full max-w-md rounded-xl p-6 sm:p-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
