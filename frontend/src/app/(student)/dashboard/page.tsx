import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ProgressBar } from '@/components/ui/progress-bar';
import { getMyProfile } from '@/features/profile/data';
import { COMPLETENESS_HREF, completenessLabel } from '@/features/profile/labels';
import { requireUser } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Dashboard' };

export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8">
      {/* Reads the session, so it streams in behind a boundary (cacheComponents). */}
      <Suspense fallback={<p className="text-ink/60">Loading your dashboard…</p>}>
        <Dashboard />
      </Suspense>
    </main>
  );
}

async function Dashboard() {
  const user = await requireUser();
  const firstName = user.fullName.split(/\s+/)[0] ?? user.fullName;

  return (
    <>
      <header>
        <h1 className="font-serif text-3xl text-ink">Welcome, {firstName}</h1>
        <p className="text-sm text-ink/60">{user.email}</p>
      </header>
      {user.role === 'student' && <ProfileProgress />}
      {user.role === 'platform_admin' && (
        <Link href="/admin" className="text-sm font-medium text-teal underline-offset-4 hover:underline">
          Open admin
        </Link>
      )}
    </>
  );
}

async function ProfileProgress() {
  const { completeness, profile } = await getMyProfile();
  const next = completeness.items.find((i) => !i.done);

  return (
    <section className="rounded-xl border border-line bg-white p-5">
      <div className="flex items-baseline justify-between">
        <p className="font-mono text-xs uppercase tracking-wide text-brass">Profile</p>
        <span className="font-mono text-sm text-ink">{completeness.percent}% complete</span>
      </div>
      <div className="mt-3">
        <ProgressBar value={completeness.percent} label="Profile completeness" />
      </div>
      {next ? (
        <p className="mt-3 text-ink">
          Next: {completenessLabel(next.key, profile.targetDegreeLevel)}.{' '}
          <Link href={COMPLETENESS_HREF[next.key]} className="font-medium text-teal underline-offset-4 hover:underline">
            Continue
          </Link>
        </p>
      ) : (
        <p className="mt-3 text-ink">
          Your profile and documents checklist is complete.
        </p>
      )}
    </section>
  );
}
