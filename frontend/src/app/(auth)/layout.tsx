import Link from 'next/link';
import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center px-4 py-10 sm:py-16">
      <Link href="/" className="mb-8 font-serif text-2xl text-ink">
        Wayfare
      </Link>
      <main className="w-full max-w-md rounded-xl border border-line bg-white p-6 shadow-sm sm:p-8">
        {children}
      </main>
    </div>
  );
}
