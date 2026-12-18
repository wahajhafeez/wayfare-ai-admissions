import Link from 'next/link';
import type { ReactNode } from 'react';

const POINTS = [
  'See which verified programs fit your profile, and why',
  'A checklist of your attestation steps, with official sources',
  'A week-by-week plan you can tick off',
] as const;

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 px-4 py-10 md:grid-cols-2 md:py-16">
      <aside className="hidden rounded-3xl bg-teal p-10 text-white md:block">
        <Link href="/" className="font-serif text-2xl">
          Wayfare
        </Link>
        <p className="mt-8 font-serif text-3xl leading-snug">Your admissions journey, mapped.</p>
        <ul className="mt-6 flex flex-col gap-3 text-white/90">
          {POINTS.map((p) => (
            <li key={p} className="flex gap-3">
              <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-white/70" />
              {p}
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm text-white/70">Wayfare never predicts or guarantees admission. The university decides.</p>
      </aside>
      <div className="flex flex-col items-center">
        <Link href="/" className="mb-6 font-serif text-2xl text-ink md:hidden">
          Wayfare
        </Link>
        <main className="w-full max-w-md rounded-xl border border-line bg-white p-6 shadow-sm sm:p-8">{children}</main>
      </div>
    </div>
  );
}
