import { describe, expect, it } from 'vitest';
import { buildJourney, currentStep, nextFrom, stepForPath, type JourneyFacts } from './journey';

const none: JourneyFacts = {
  profileReady: false,
  documentCount: 0,
  shortlistedCount: 0,
  hasAssessment: false,
  hasRoadmap: false,
  tasksTotal: 0,
  tasksDone: 0,
};
const states = (f: Partial<JourneyFacts>) => buildJourney({ ...none, ...f }).map((s) => s.state);

describe('student journey', () => {
  it('starts at the profile and marks exactly one step as "now"', () => {
    expect(states({})).toEqual(['now', 'todo', 'todo', 'todo', 'todo']);
    expect(states({ profileReady: true })).toEqual(['done', 'now', 'todo', 'todo', 'todo']);
    expect(states({ profileReady: true, documentCount: 2, shortlistedCount: 1 })).toEqual([
      'done',
      'done',
      'done',
      'now',
      'todo',
    ]);
  });

  it('keeps the earliest unfinished step as "now" even if later ones are done', () => {
    // Shortlisted programs but no documents yet: documents is still the step to do.
    expect(states({ profileReady: true, shortlistedCount: 2 })).toEqual(['done', 'now', 'done', 'todo', 'todo']);
  });

  it('sends the plan step to the assessment until it is bought, then to the roadmap', () => {
    const plan = (f: Partial<JourneyFacts>) => buildJourney({ ...none, ...f }).find((s) => s.key === 'plan');
    expect(plan({})).toMatchObject({ href: '/assessment', cta: 'Get my plan' });
    expect(plan({ hasAssessment: true })).toMatchObject({ href: '/roadmap', cta: 'Build my roadmap', state: 'todo' });
    expect(plan({ hasAssessment: true, hasRoadmap: true })?.state).not.toBe('now');
  });

  it('finishes when every task is done', () => {
    const all = buildJourney({
      profileReady: true,
      documentCount: 1,
      shortlistedCount: 1,
      hasAssessment: true,
      hasRoadmap: true,
      tasksTotal: 4,
      tasksDone: 4,
    });
    expect(currentStep(all)).toBeNull();
    expect(all.at(-1)?.status).toBe('4 of 4 done');
  });

  it('points from any page to the step the student should do next', () => {
    const steps = buildJourney({ ...none, profileReady: true });
    expect(stepForPath('/matches/abc')).toBe('matches');
    expect(stepForPath('/dashboard')).toBeNull();
    // On a finished step: go on to the current one.
    expect(nextFrom(steps, 'profile')?.key).toBe('documents');
    // On the current step: nothing to point to until it is done.
    expect(nextFrom(steps, 'documents')).toBeNull();
    // Browsing ahead: come back to the current step.
    expect(nextFrom(steps, 'tasks')?.key).toBe('documents');
  });

  it('never words a status as a chance or a score', () => {
    const text = JSON.stringify(buildJourney({ ...none, profileReady: true, documentCount: 3 }));
    expect(text).not.toMatch(/chance|probab|score|%/i);
  });
});
