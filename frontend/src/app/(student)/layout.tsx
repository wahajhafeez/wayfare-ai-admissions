import Link from 'next/link';
import type { ReactNode } from 'react';
import { SignOutButton } from '@/features/auth/components/sign-out-button';

// Static chrome: no session read here, so it prerenders and each page streams its own data.
export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-white/70">
        <nav aria-label="Main" className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
          <Link href="/dashboard" className="font-serif text-xl text-ink">
            Wayfare
          </Link>
          <Link href="/dashboard" className="text-sm text-ink/80 hover:text-ink">
            Dashboard
          </Link>
          <Link href="/profile" className="text-sm text-ink/80 hover:text-ink">
            My profile
          </Link>
          <Link href="/documents" className="text-sm text-ink/80 hover:text-ink">
            Documents
          </Link>
          <Link href="/matches" className="text-sm text-ink/80 hover:text-ink">
            Matches
          </Link>
          <Link href="/roadmap" className="text-sm text-ink/80 hover:text-ink">
            Roadmap
          </Link>
          <Link href="/tasks" className="text-sm text-ink/80 hover:text-ink">
            Tasks
          </Link>
          <div className="ml-auto">
            <SignOutButton />
          </div>
        </nav>
      </header>
      {children}
    </div>
  );
}
