import type {
  AttestationConditions,
  AttestationRule,
  AttestationStep,
  ChecklistStep,
  PortalType,
  ProgramDetail,
  SourceRef,
  TaskKind,
} from '@wayfare/shared';
import { intakeDeadlines, type StudentFacts } from '../matching/matcher.js';

// Pure functions (product rule #3): which attestation steps apply is decided by rule rows, never
// by authority- or board-specific code. Change the data → the checklist changes.

const DAY = 86_400_000;
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) =>
  Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY,
  );

export interface ChecklistContext {
  facts: StudentFacts;
  /** Portal types of the shortlisted programs (e.g. uni_assist, studielink). */
  portalTypes: PortalType[];
  today: string;
}

const anyOf = <T>(wanted: readonly T[] | undefined, have: readonly T[]) =>
  !wanted || wanted.some((w) => have.includes(w));

export function conditionsMatch(
  c: AttestationConditions,
  ctx: ChecklistContext,
): boolean {
  const { profile, educationRecords } = ctx.facts;
  const bodies = educationRecords.map((r) => r.awardingBody.toLowerCase());
  return (
    anyOf(
      c.educationLevels,
      educationRecords.map((r) => r.level),
    ) &&
    (!c.awardingBodyIncludes ||
      c.awardingBodyIncludes.some((x) =>
        bodies.some((b) => b.includes(x.toLowerCase())),
      )) &&
    anyOf(
      c.targetDegreeLevels,
      profile.targetDegreeLevel ? [profile.targetDegreeLevel] : [],
    ) &&
    anyOf(c.destinationCountries, profile.destinationCountries) &&
    anyOf(c.portalTypes, ctx.portalTypes)
  );
}

const isActive = (r: AttestationRule, today: string) =>
  (r.activeFrom === null || r.activeFrom <= today) &&
  (r.activeTo === null || today < r.activeTo);

/** The student's ordered attestation checklist. A step applies if any active rule for it matches. */
export function resolveChecklist(
  rules: AttestationRule[],
  steps: AttestationStep[],
  ctx: ChecklistContext,
): ChecklistStep[] {
  const byStep = new Map<string, { sequence: number; depends: Set<string> }>();
  for (const rule of rules) {
    if (!isActive(rule, ctx.today) || !conditionsMatch(rule.conditions, ctx))
      continue;
    const current = byStep.get(rule.stepId);
    byStep.set(rule.stepId, {
      sequence: Math.min(current?.sequence ?? Infinity, rule.sequence),
      depends: new Set([...(current?.depends ?? []), ...rule.dependsOnStepIds]),
    });
  }
  const included = steps.filter((s) => byStep.has(s.id));
  const ids = new Set(included.map((s) => s.id));
  return included
    .map((s) => {
      const meta = byStep.get(s.id);
      return {
        step: s,
        sequence: meta?.sequence ?? 0,
        depends: [...(meta?.depends ?? [])].filter(
          (d) => ids.has(d) && d !== s.id,
        ),
      };
    })
    .sort(
      (a, b) =>
        a.sequence - b.sequence || a.step.title.localeCompare(b.step.title),
    )
    .map((x, i) => ({ ...x.step, order: i + 1, dependsOnStepIds: x.depends }));
}

export interface PlannedTask {
  key: string;
  kind: TaskKind;
  title: string;
  why: string;
  dueOn: string | null;
  weekIndex: number;
  programId: string | null;
  sourceId: string | null;
  /**
   * The fact behind the task as it is right now: freshness and open conflicts are those of the
   * fact itself (a deadline, a step), not only of its page. Not stored; read again on every load.
   */
  source: SourceRef | null;
  dependsOnKeys: string[];
  atRisk: boolean;
}

/** What a saved task says, as far as the comparison with today's facts needs it. */
export interface SavedTaskFacts {
  key: string;
  title: string;
  why: string;
  dueOn: string | null;
  sourceId: string | null;
}

/**
 * Compares the saved tasks with a plan built from today's facts for the same build day. A saved
 * task has changed when its text, date or source differs, or when it is no longer planned. The
 * roadmap is outdated when any task changed or a newly planned task is missing. Nothing is
 * rewritten here: the student sees the mismatch and rebuilds (product rule 2).
 */
export function diffAgainstLivePlan(
  saved: readonly SavedTaskFacts[],
  live: readonly PlannedTask[],
): { changedKeys: Set<string>; isOutdated: boolean } {
  const liveByKey = new Map(live.map((t) => [t.key, t]));
  const changedKeys = new Set<string>();
  for (const task of saved) {
    const now = liveByKey.get(task.key);
    if (
      !now ||
      now.title !== task.title ||
      now.why !== task.why ||
      now.dueOn !== task.dueOn ||
      now.sourceId !== task.sourceId
    )
      changedKeys.add(task.key);
  }
  const savedKeys = new Set(saved.map((t) => t.key));
  const hasNewTask = live.some((t) => !savedKeys.has(t.key));
  return { changedKeys, isOutdated: changedKeys.size > 0 || hasNewTask };
}

const TEST_NAMES = {
  ielts_academic: 'IELTS Academic',
  toefl_ibt: 'TOEFL iBT',
  pte_academic: 'PTE Academic',
  duolingo: 'Duolingo',
} as const;

/**
 * Week-by-week plan from the checklist and the shortlisted programs' deadlines. Attestation steps
 * run in order from today using each step's longest estimate; applications work back from each
 * program's deadline. Anything that can't finish in time is flagged `atRisk`, never hidden.
 */
export function generatePlan(
  facts: StudentFacts,
  programs: ProgramDetail[],
  checklist: ChecklistStep[],
  today: string,
): { tasks: PlannedTask[]; anchorDeadline: string | null } {
  const deadlines = programs
    .map((p) => ({
      program: p,
      deadline: intakeDeadlines(p.deadlines, facts.profile, today).next,
    }))
    .sort((a, b) =>
      (a.deadline?.dueOn ?? '9999').localeCompare(b.deadline?.dueOn ?? '9999'),
    );
  const anchor = deadlines.find((d) => d.deadline)?.deadline?.dueOn ?? null;
  const drafts: Omit<PlannedTask, 'weekIndex' | 'atRisk' | 'sourceId'>[] = [];

  const hasTest = facts.testScores.some((s) => s.status === 'taken');
  if (!hasTest) {
    const accepted = [
      ...new Set(
        programs.flatMap((p) =>
          p.languageRequirements.map((r) => TEST_NAMES[r.test]),
        ),
      ),
    ];
    drafts.push({
      key: 'english-test',
      kind: 'english_test',
      title: 'Take an English test your programs accept',
      why: accepted.length
        ? `Your programs list ${accepted.join(', ')}. Results take a few weeks, and some programs reject late scores.`
        : 'Every English-taught program asks for proof of English. Check which tests your programs accept.',
      dueOn: anchor ? addDays(anchor, -70) : addDays(today, 56),
      programId: null,
      source:
        programs.flatMap((p) => p.languageRequirements)[0]?.source ?? null,
      dependsOnKeys: [],
    });
  }

  let cursor = today;
  const stepKey = (id: string) => `attestation:${id}`;
  for (const step of checklist) {
    cursor = addDays(
      cursor,
      step.processingDaysMax ?? step.processingDaysMin ?? 14,
    );
    drafts.push({
      key: stepKey(step.id),
      kind: 'attestation',
      title: step.title,
      why: step.why,
      dueOn: cursor,
      programId: null,
      source: step.source,
      dependsOnKeys: step.dependsOnStepIds.map(stepKey),
    });
  }
  const attestationKeys = checklist.map((s) => stepKey(s.id));

  for (const { program, deadline } of deadlines) {
    const docsKey = `documents:${program.id}`;
    drafts.push({
      key: docsKey,
      kind: 'documents',
      title: `Prepare documents for ${program.name}`,
      why: `Transcripts, degree, CV, motivation letter and references as ${program.university.name}'s page lists them.`,
      dueOn: deadline ? addDays(deadline.dueOn, -21) : null,
      programId: program.id,
      source: program.source,
      dependsOnKeys: attestationKeys,
    });
    drafts.push({
      key: `apply:${program.id}`,
      kind: 'application',
      title: `Submit your application: ${program.name}${program.portal ? ` (via ${program.portal.name})` : ''}`,
      why: deadline
        ? `The deadline is ${deadline.dueOn} (${deadline.timezone})${deadline.appliesTo ? ` for ${deadline.appliesTo}` : ''}. Submit early; portals get slow near deadlines.`
        : 'No verified deadline yet — check the program page and add a reminder.',
      dueOn: deadline?.dueOn ?? null,
      programId: program.id,
      source: deadline?.source ?? program.source,
      dependsOnKeys: [docsKey],
    });
  }

  const dated = drafts.filter((d) => d.dueOn);
  const lastWeek = Math.max(
    1,
    ...dated.map((d) => Math.ceil(daysBetween(today, d.dueOn ?? today) / 7)),
  );
  const tasks = drafts.map((d) => {
    const weekIndex = d.dueOn
      ? Math.max(1, Math.ceil(daysBetween(today, d.dueOn) / 7))
      : lastWeek + 1;
    const atRisk =
      d.dueOn !== null &&
      (d.dueOn < today ||
        (d.kind === 'attestation' &&
          anchor !== null &&
          d.dueOn > addDays(anchor, -21)));
    return { ...d, sourceId: d.source?.id ?? null, weekIndex, atRisk };
  });
  return {
    tasks: tasks.sort(
      (a, b) =>
        a.weekIndex - b.weekIndex ||
        (a.dueOn ?? '').localeCompare(b.dueOn ?? ''),
    ),
    anchorDeadline: anchor,
  };
}
