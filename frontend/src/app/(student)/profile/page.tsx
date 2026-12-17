import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { CompletenessCard } from '@/features/profile/components/completeness-card';
import { EducationSection } from '@/features/profile/components/education-section';
import { PlansForm } from '@/features/profile/components/plans-form';
import { TestScoresSection } from '@/features/profile/components/test-scores-section';
import { getMyProfile } from '@/features/profile/data';
import { requireRole } from '@/lib/auth/current-user';
import { NextStep } from '@/features/journey/components/next-step';

export const metadata: Metadata = { title: 'My profile' };

export default function ProfilePage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8">
      <div>
        <h1 className="font-serif text-3xl text-ink">My profile</h1>
        <p className="mt-1 text-sm text-ink/70">
          Your plans, qualifications and English test. Wayfare uses these to check program
          requirements and plan your documents.
        </p>
      </div>
      <Suspense fallback={<p className="text-ink/60">Loading your profile…</p>}>
        <Profile />
      </Suspense>
      <NextStep page="profile" />
    </main>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-6 rounded-xl border border-line bg-white p-5">
      <h2 id={`${id}-heading`} className="mb-4 font-serif text-xl text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

async function Profile() {
  await requireRole('student');
  const { profile, educationRecords, testScores, completeness } = await getMyProfile();
  const thisYear = new Date().getUTCFullYear();
  const years = Array.from({ length: 5 }, (_, i) => thisYear + i);

  return (
    <>
      <CompletenessCard completeness={completeness} targetDegreeLevel={profile.targetDegreeLevel} />
      <Section id="plans" title="Your study plans">
        <p className="mb-4 text-sm text-ink/70">
          Nationality: <span className="font-medium text-ink">Pakistan</span>
          <span className="block text-xs text-ink/60">Wayfare currently supports applicants with Pakistani nationality.</span>
        </p>
        <PlansForm profile={profile} years={years} />
      </Section>
      <Section id="education" title="Education">
        <EducationSection records={educationRecords} />
      </Section>
      <Section id="english" title="English test">
        <TestScoresSection scores={testScores} />
      </Section>
    </>
  );
}
