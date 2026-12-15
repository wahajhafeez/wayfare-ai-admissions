import type {
  AttestationRule,
  AttestationStep,
  Profile,
  ProgramDetail,
  SourceRef,
} from '@wayfare/shared';
import type { StudentFacts } from '../matching/matcher.js';
import {
  diffAgainstLivePlan,
  generatePlan,
  resolveChecklist,
} from './engine.js';

const src: SourceRef = {
  id: '01a21400-0000-7000-8000-000000000001',
  url: 'https://example.gov.pk',
  title: 'Official page',
  type: 'official_government',
  confidence: 'high',
  status: 'active',
  lastVerifiedAt: '2026-11-01T00:00:00.000Z',
  nextVerificationDue: '2026-12-01T00:00:00.000Z',
  isStale: false,
  hasConflict: false,
};
const step = (
  id: string,
  title: string,
  days: number | null = 10,
): AttestationStep => ({
  id,
  authority: 'hec',
  title,
  why: 'why',
  requiredDocuments: [],
  officialUrl: null,
  processingDaysMin: null,
  processingDaysMax: days,
  feeNote: null,
  source: src,
});
const rule = (
  stepId: string,
  sequence: number,
  conditions: AttestationRule['conditions'] = {},
  extra: Partial<AttestationRule> = {},
): AttestationRule => ({
  id: `r-${stepId}-${sequence}`,
  stepId,
  conditions,
  sequence,
  dependsOnStepIds: [],
  activeFrom: null,
  activeTo: null,
  ...extra,
});
const profile: Profile = {
  nationality: 'PK',
  targetDegreeLevel: 'master',
  destinationCountries: ['DE'],
  targetIntakeYear: 2027,
  targetIntakeSeason: 'autumn',
};
const facts = (
  bodies: string[] = ['COMSATS University Islamabad'],
): StudentFacts => ({
  profile,
  testScores: [],
  educationRecords: bodies.map((b, i) => ({
    id: `01a21400-0000-7000-8000-00000000000${i}`,
    level: i === 0 ? 'bachelor' : 'a_level',
    status: 'completed',
    institution: b,
    awardingBody: b,
    fieldOfStudy: 'CS',
    durationYears: 4,
    gradingScheme: 'cgpa',
    gradeValue: 3.2,
    gradeScale: 4,
    division: null,
    subjects: [],
    completionYear: 2022,
    completionMonth: null,
  })),
});
const ctx = (
  f: StudentFacts,
  portalTypes: ('uni_assist' | 'studielink')[] = [],
) => ({ facts: f, portalTypes, today: '2026-11-26' });

const COLLECT = '01a21400-0000-7000-8000-0000000000a1';
const IBCC = '01a21400-0000-7000-8000-0000000000a2';
const HEC = '01a21400-0000-7000-8000-0000000000a3';
const steps = [
  step(COLLECT, 'Collect originals', 7),
  step(IBCC, 'IBCC equivalence', 30),
  step(HEC, 'HEC attestation', 20),
];

describe('attestation rules engine', () => {
  it('builds the checklist from data, and changes when the data changes — not the code', () => {
    const rules = [
      rule(COLLECT, 1),
      rule(IBCC, 2, { awardingBodyIncludes: ['Cambridge'] }),
      rule(
        HEC,
        3,
        { educationLevels: ['bachelor'], destinationCountries: ['DE'] },
        { dependsOnStepIds: [IBCC, COLLECT] },
      ),
    ];
    const local = resolveChecklist(rules, steps, ctx(facts()));
    expect(local.map((s) => s.title)).toEqual([
      'Collect originals',
      'HEC attestation',
    ]);
    expect(local[1]?.dependsOnStepIds).toEqual([COLLECT]); // IBCC isn't in this checklist

    const cambridge = resolveChecklist(
      rules,
      steps,
      ctx(facts(['COMSATS University Islamabad', 'Cambridge (CAIE)'])),
    );
    expect(cambridge.map((s) => s.title)).toEqual([
      'Collect originals',
      'IBCC equivalence',
      'HEC attestation',
    ]);

    // Same student, different data: an admin retires the HEC rule → the step disappears.
    const retired = rules.map((r) =>
      r.stepId === HEC ? { ...r, activeTo: '2026-11-01' } : r,
    );
    expect(
      resolveChecklist(retired, steps, ctx(facts())).map((s) => s.title),
    ).toEqual(['Collect originals']);
  });

  it('plans attestation from today and applications back from each deadline, flagging risk', () => {
    const program = {
      id: '01a21400-0000-7000-8000-0000000000f1',
      name: 'MSc Example',
      university: {
        id: 'u',
        name: 'Example University',
        city: 'Berlin',
        countryCode: 'DE',
      },
      source: src,
      portal: { id: 'p', name: 'uni-assist' },
      languageRequirements: [
        {
          id: 'l',
          test: 'ielts_academic',
          minOverall: 6.5,
          minSubscores: null,
          waiverConditions: null,
          source: src,
        },
      ],
      deadlines: [
        {
          id: 'd',
          kind: 'application',
          intakeSeason: 'autumn',
          intakeYear: 2027,
          dueOn: '2027-01-15',
          appliesTo: null,
          timezone: 'Europe/Berlin',
          source: src,
        },
      ],
    } as unknown as ProgramDetail;
    const checklist = resolveChecklist(
      [rule(COLLECT, 1), rule(IBCC, 2), rule(HEC, 3)],
      steps,
      ctx(facts()),
    );
    const { tasks, anchorDeadline } = generatePlan(
      facts(),
      [program],
      checklist,
      '2026-11-26',
    );
    expect(anchorDeadline).toBe('2027-01-15');
    // Chronological: whatever is due first comes first.
    expect(tasks.map((t) => t.key)).toEqual([
      'english-test',
      `attestation:${COLLECT}`,
      `documents:${program.id}`,
      `attestation:${IBCC}`,
      `apply:${program.id}`,
      `attestation:${HEC}`,
    ]);
    expect(tasks[0]).toMatchObject({
      dueOn: '2026-11-06',
      atRisk: true,
      weekIndex: 1,
    }); // 10 weeks before the deadline is already past
    const hec = tasks.find((t) => t.key === `attestation:${HEC}`);
    expect(hec?.dueOn).toBe('2027-01-22'); // 7 + 30 + 20 days from today
    expect(hec?.atRisk).toBe(true); // finishes after the deadline − 3 weeks
    expect(tasks.find((t) => t.key === `apply:${program.id}`)).toMatchObject({
      dueOn: '2027-01-15',
      weekIndex: 8,
      sourceId: src.id,
    });
    expect(tasks.every((t) => t.weekIndex >= 1)).toBe(true);

    // Product rule 2: buffers are labelled as Wayfare's own, and no document list is invented.
    const text = tasks.map((t) => t.why).join(' ');
    expect(text).toMatch(/planning buffer/);
    expect(text).not.toMatch(/motivation letter|few weeks|portals get slow/i);
  });

  it('gives a step with no processing time on file no date, and never a made-up one', () => {
    const checklist = resolveChecklist(
      [rule(COLLECT, 1), rule(IBCC, 2)],
      [
        step(COLLECT, 'Collect originals', 7),
        { ...step(IBCC, 'IBCC equivalence', 30), processingDaysMax: null },
      ],
      ctx(facts()),
    );
    const { tasks } = generatePlan(facts(), [], checklist, '2026-11-26');
    const ibcc = tasks.find((t) => t.key === `attestation:${IBCC}`);
    expect(ibcc).toMatchObject({ dueOn: null, atRisk: false, weekIndex: 1 });
    // No deadline and no test on file: the English task has no invented date either.
    expect(tasks.find((t) => t.key === 'english-test')?.dueOn).toBeNull();
  });

  it('says so when a program lists several deadlines or is being re-checked', () => {
    const deadline = (id: string, dueOn: string, appliesTo: string) => ({
      id,
      kind: 'application',
      intakeSeason: 'autumn',
      intakeYear: 2027,
      dueOn,
      appliesTo,
      timezone: 'Europe/Amsterdam',
      source: src,
    });
    const program = {
      id: '01a21400-0000-7000-8000-0000000000f2',
      name: 'MSc Two Deadlines',
      status: 'needs_reverification',
      university: {
        id: 'u',
        name: 'Example',
        city: 'Delft',
        countryCode: 'NL',
      },
      source: src,
      portal: null,
      languageRequirements: [],
      deadlines: [
        deadline('d1', '2027-01-15', 'non-EU applicants'),
        deadline('d2', '2027-04-01', 'EU applicants'),
      ],
    } as unknown as ProgramDetail;
    const { tasks } = generatePlan(facts(), [program], [], '2026-11-26');
    const apply = tasks.find((t) => t.key === `apply:${program.id}`);
    expect(apply?.dueOn).toBe('2027-01-15'); // the earliest, so nothing is missed
    expect(apply?.why).toMatch(/more than one application deadline/);
    expect(apply?.why).toMatch(/re-checking its facts/);
  });

  // Product rule 2: a saved plan must not keep showing a fact that has since changed or been
  // flagged. The saved task is compared with today's facts; nothing is rewritten silently.
  describe('saved plan against live facts', () => {
    const programWith = (dueOn: string, deadlineSource: SourceRef = src) =>
      ({
        id: '01a21400-0000-7000-8000-0000000000f1',
        name: 'MSc Example',
        university: { id: 'u', name: 'Example University' },
        source: src,
        portal: null,
        languageRequirements: [],
        deadlines: [
          {
            id: 'd',
            kind: 'application',
            intakeSeason: 'autumn',
            intakeYear: 2027,
            dueOn,
            appliesTo: null,
            timezone: 'Europe/Berlin',
            source: deadlineSource,
          },
        ],
      }) as unknown as ProgramDetail;
    const BUILT_ON = '2026-11-26';
    const plan = (program: ProgramDetail | null) =>
      generatePlan(facts(), program ? [program] : [], [], BUILT_ON).tasks;
    const saved = plan(programWith('2027-01-15'));
    const applyKey = 'apply:01a21400-0000-7000-8000-0000000000f1';

    it('reports nothing when the facts are the same', () => {
      expect(
        diffAgainstLivePlan(saved, plan(programWith('2027-01-15'))),
      ).toEqual({ changedKeys: new Set(), isOutdated: false });
    });

    it('marks the tasks that rely on a deadline the admin moved', () => {
      const { changedKeys, isOutdated } = diffAgainstLivePlan(
        saved,
        plan(programWith('2027-02-01')),
      );
      expect(isOutdated).toBe(true);
      expect(changedKeys.has(applyKey)).toBe(true);
      // The English-test task is counted back from the same deadline, so it moved too.
      expect(changedKeys.has('english-test')).toBe(true);
    });

    it('marks every task of a program that left the plan', () => {
      const { changedKeys, isOutdated } = diffAgainstLivePlan(
        saved,
        plan(null),
      );
      expect(isOutdated).toBe(true);
      expect(changedKeys.has(applyKey)).toBe(true);
    });

    it('is outdated when today’s plan has a task the saved one lacks', () => {
      const withoutApply = saved.filter((t) => t.key !== applyKey);
      expect(
        diffAgainstLivePlan(withoutApply, plan(programWith('2027-01-15'))),
      ).toEqual({ changedKeys: new Set(), isOutdated: true });
    });

    it('carries the fact’s own conflict and staleness on the task', () => {
      const flagged: SourceRef = { ...src, hasConflict: true, isStale: true };
      const live = plan(programWith('2027-01-15', flagged));
      // A flag is not a change of the fact: the text and date still match.
      expect(diffAgainstLivePlan(saved, live).isOutdated).toBe(false);
      expect(live.find((t) => t.key === applyKey)?.source).toMatchObject({
        hasConflict: true,
        isStale: true,
      });
    });
  });
});
