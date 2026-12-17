// The student's path through Wayfare, in order. Pure: the same facts always give the same steps.
// It only describes what the student has done in the app; it never rates admission chances.

export const JOURNEY_STEP_KEYS = ['profile', 'documents', 'matches', 'plan', 'tasks'] as const;
export type JourneyStepKey = (typeof JOURNEY_STEP_KEYS)[number];
export type JourneyState = 'done' | 'now' | 'todo';

export interface JourneyFacts {
  /** Study plans and the qualification matching needs are saved. */
  profileReady: boolean;
  /** Documents that passed the upload checks. */
  documentCount: number;
  /** Programs on the student's list. */
  shortlistedCount: number;
  hasAssessment: boolean;
  hasRoadmap: boolean;
  tasksTotal: number;
  tasksDone: number;
}

export interface JourneyStep {
  key: JourneyStepKey;
  /** 1-based position. */
  number: number;
  title: string;
  /** What this step is for, in one line. */
  hint: string;
  /** Where the step lives. */
  href: string;
  /** Button text when this is the step to do now. */
  cta: string;
  state: JourneyState;
  /** Short status in plain words, e.g. "2 documents". */
  status: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function buildJourney(f: JourneyFacts): JourneyStep[] {
  const planHref = f.hasAssessment ? '/roadmap' : '/assessment';
  const allTasksDone = f.tasksTotal > 0 && f.tasksDone === f.tasksTotal;
  const raw: (Omit<JourneyStep, 'number' | 'state'> & { done: boolean })[] = [
    {
      key: 'profile',
      title: 'Your profile',
      hint: 'Study plans, degree and English test',
      href: '/profile',
      cta: 'Complete my profile',
      done: f.profileReady,
      status: f.profileReady ? 'Ready for matching' : 'Not complete yet',
    },
    {
      key: 'documents',
      title: 'Documents',
      hint: 'Transcript, degree and passport',
      href: '/documents',
      cta: 'Upload my documents',
      done: f.documentCount > 0,
      status: f.documentCount > 0 ? `${plural(f.documentCount, 'document')} uploaded` : 'Nothing uploaded yet',
    },
    {
      key: 'matches',
      title: 'Programs',
      hint: 'See what fits and build your list',
      href: '/matches',
      cta: 'Choose my programs',
      done: f.shortlistedCount > 0,
      status: f.shortlistedCount > 0 ? `${plural(f.shortlistedCount, 'program')} on your list` : 'No program on your list yet',
    },
    {
      key: 'plan',
      title: 'Your plan',
      hint: 'Roadmap and attestation checklist',
      href: planHref,
      cta: f.hasAssessment ? 'Build my roadmap' : 'Get my plan',
      done: f.hasAssessment && f.hasRoadmap,
      status: f.hasRoadmap && f.hasAssessment ? 'Roadmap built' : f.hasAssessment ? 'Ready to build' : 'Not started',
    },
    {
      key: 'tasks',
      title: 'Tasks',
      hint: 'Work through it week by week',
      href: '/tasks',
      cta: 'Open my tasks',
      done: allTasksDone,
      status: f.tasksTotal > 0 ? `${f.tasksDone} of ${f.tasksTotal} done` : 'Appear once your roadmap is built',
    },
  ];
  // "Now" is the first step that isn't done; earlier steps can't be skipped past in the display.
  const current = raw.findIndex((s) => !s.done);
  return raw.map(({ done, ...step }, i) => ({
    ...step,
    number: i + 1,
    state: done ? 'done' : i === current ? 'now' : 'todo',
  }));
}

/** The step to do now, or null when every step is done. */
export const currentStep = (steps: JourneyStep[]): JourneyStep | null => steps.find((s) => s.state === 'now') ?? null;

const PAGE_STEP: [prefix: string, key: JourneyStepKey][] = [
  ['/profile', 'profile'],
  ['/documents', 'documents'],
  ['/matches', 'matches'],
  ['/assessment', 'plan'],
  ['/roadmap', 'plan'],
  ['/tasks', 'tasks'],
];
/** Which journey step a page belongs to (for the "what's next" bar). */
export const stepForPath = (pathname: string): JourneyStepKey | null =>
  PAGE_STEP.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1] ?? null;

/**
 * What to offer at the bottom of a page: the student's current step if it is somewhere else,
 * otherwise the step after this page's. Null when there is nothing further to point to.
 */
export function nextFrom(steps: JourneyStep[], pageKey: JourneyStepKey): JourneyStep | null {
  const now = currentStep(steps);
  if (now && now.key !== pageKey) return now;
  const here = steps.findIndex((s) => s.key === pageKey);
  // On the current step itself: point forward only once this step is done.
  const page = steps[here];
  if (!page || page.state !== 'done') return null;
  return steps[here + 1] ?? null;
}
