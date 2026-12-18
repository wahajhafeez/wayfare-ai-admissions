import type { Metadata } from 'next';
import { Suspense, type ReactNode } from 'react';
import { CompletenessCard } from '@/features/profile/components/completeness-card';
import { EducationSection } from '@/features/profile/components/education-section';
import { PlansForm } from '@/features/profile/components/plans-form';
import { TestScoresSection } from '@/features/profile/components/test-scores-section';
import { getMyProfile } from '@/features/profile/data';
import {
  COUNTRY_NAMES,
  DEGREE_LEVEL_LABELS,
  EDUCATION_LEVEL_LABELS,
  ENGLISH_TEST_LABELS,
  INTAKE_SEASON_LABELS,
  TEST_STATUS_LABELS,
} from '@/features/profile/labels';
import { StatusTag } from '@/components/ui/status-tag';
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

function Step({
  id,
  number,
  title,
  done,
  summary,
  children,
}: {
  id: string;
  number: number;
  title: string;
  done: boolean;
  /** One line shown when the step is done and folded. */
  summary: string;
  children: ReactNode;
}) {
  // Open while there is something to fill in; folds to a one-line summary once saved. The student
  // can always open it again (a native <details>, so it works without JavaScript).
  return (
    <details id={id} open={!done} className="group scroll-mt-20 rounded-xl border border-line bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/40">
        <span
          aria-hidden
          className={`flex size-8 shrink-0 items-center justify-center rounded-full border-2 font-mono text-sm ${done ? 'border-teal bg-teal text-white' : 'border-brass text-ink'}`}
        >
          {done ? '✓' : number}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-serif text-xl text-ink">{title}</span>
          <span className="truncate text-sm text-ink/70 group-open:hidden">{summary}</span>
        </span>
        <StatusTag tone={done ? 'ok' : 'progress'}>{done ? 'Done' : 'To do'}</StatusTag>
        <span aria-hidden className="text-sm text-teal group-open:hidden">
          {done ? 'Edit' : 'Open'}
        </span>
      </summary>
      <div className="border-t border-line p-5">{children}</div>
    </details>
  );
}

async function Profile() {
  await requireRole('student');
  const { profile, educationRecords, testScores, completeness } = await getMyProfile();
  const thisYear = new Date().getUTCFullYear();
  const years = Array.from({ length: 5 }, (_, i) => thisYear + i);

  const plansDone =
    profile.targetDegreeLevel !== null &&
    profile.destinationCountries.length > 0 &&
    profile.targetIntakeYear !== null &&
    profile.targetIntakeSeason !== null;
  const plansSummary = plansDone
    ? `${profile.targetDegreeLevel ? DEGREE_LEVEL_LABELS[profile.targetDegreeLevel] : ''} · ${profile.destinationCountries.map((c) => COUNTRY_NAMES[c]).join(', ')} · ${profile.targetIntakeSeason ? INTAKE_SEASON_LABELS[profile.targetIntakeSeason].label : ''} ${profile.targetIntakeYear ?? ''}`
    : 'Degree level, countries and intake';
  const educationSummary =
    educationRecords.length > 0
      ? educationRecords.map((r) => `${EDUCATION_LEVEL_LABELS[r.level]}, ${r.institution}`).join(' · ')
      : 'Add your qualifications, with grades as your documents state them';
  const englishSummary =
    testScores.length > 0
      ? testScores.map((t) => `${ENGLISH_TEST_LABELS[t.test]} (${TEST_STATUS_LABELS[t.status]})`).join(' · ')
      : 'Add a test you have taken, booked or plan to take';

  return (
    <>
      <CompletenessCard completeness={completeness} targetDegreeLevel={profile.targetDegreeLevel} />
      <Step id="plans" number={1} title="Your study plans" done={plansDone} summary={plansSummary}>
        <p className="mb-4 text-sm text-ink/70">
          Nationality: <span className="font-medium text-ink">Pakistan</span>
          <span className="block text-xs text-ink/60">Wayfare currently supports applicants with Pakistani nationality.</span>
        </p>
        <PlansForm profile={profile} years={years} />
      </Step>
      <Step id="education" number={2} title="Education" done={educationRecords.length > 0} summary={educationSummary}>
        <EducationSection records={educationRecords} />
      </Step>
      <Step id="english" number={3} title="English test" done={testScores.length > 0} summary={englishSummary}>
        <TestScoresSection scores={testScores} />
      </Step>
    </>
  );
}
