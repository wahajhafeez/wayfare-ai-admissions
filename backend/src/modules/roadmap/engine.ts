import {
  PROGRAM_RECHECK_NOTICE,
  SEVERAL_DEADLINES_NOTICE,
  type AttestationConditions,
  type AttestationRule,
  type AttestationStep,
  type ChecklistStep,
  type PortalType,
  type ProgramDetail,
  type SourceRef,
  type TaskKind,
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
 * Planning buffers. These are Wayfare's own suggestions, not facts from any source, and every task
 * text that uses one says so (product rule 2: nothing invented is shown as a verified fact).
 */
const ENGLISH_TEST_BUFFER_DAYS = 70;
const DOCUMENTS_BUFFER_DAYS = 21;

type Draft = Omit<PlannedTask, 'weekIndex' | 'atRisk' | 'sourceId'> & {
  /** For a task without a date: the day it is placed on in the week view. */
  placeOn?: string;
};

/**
 * Week-by-week plan from the checklist and the shortlisted programs' deadlines. Attestation steps
 * run in order from today using each step's longest estimate; a step with no estimate on file
 * gets no date at all (never a made-up one). Applications work back from each program's deadline.
 * Anything that can't finish in time is flagged `atRisk`, never hidden.
 */
export function generatePlan(
  facts: StudentFacts,
  programs: ProgramDetail[],
  checklist: ChecklistStep[],
  today: string,
): { tasks: PlannedTask[]; anchorDeadline: string | null } {
  const deadlines = programs
    .map((p) => {
      const { next, others } = intakeDeadlines(
        p.deadlines,
        facts.profile,
        today,
      );
      return { program: p, deadline: next, others };
    })
    .sort((a, b) =>
      (a.deadline?.dueOn ?? '9999').localeCompare(b.deadline?.dueOn ?? '9999'),
    );
  const anchor = deadlines.find((d) => d.deadline)?.deadline?.dueOn ?? null;
  const drafts: Draft[] = [];

  const hasTest = facts.testScores.some((s) => s.status === 'taken');
  if (!hasTest) {
    const langReqs = programs.flatMap((p) => p.languageRequirements);
    const accepted = [...new Set(langReqs.map((r) => TEST_NAMES[r.test]))];
    const sourceIds = new Set(langReqs.map((r) => r.source.id));
    drafts.push({
      key: 'english-test',
      kind: 'english_test',
      title: 'Take an English test your programs accept',
      why:
        (accepted.length
          ? `Your programs list ${accepted.join(', ')}.`
          : 'Wayfare has no verified English requirement for your programs yet. Check which tests each program accepts on its page.') +
        (anchor
          ? ` Suggested date: ${ENGLISH_TEST_BUFFER_DAYS / 7} weeks before your earliest deadline. That gap is Wayfare's planning buffer, not a rule from a university; check how long your test takes to report results.`
          : ' No verified deadline yet, so this has no date.'),
      dueOn: anchor ? addDays(anchor, -ENGLISH_TEST_BUFFER_DAYS) : null,
      placeOn: today,
      programId: null,
      // Only cite a page when the whole sentence comes from that one page.
      source: sourceIds.size === 1 ? (langReqs[0]?.source ?? null) : null,
      dependsOnKeys: [],
    });
  }

  let cursor = today;
  const stepKey = (id: string) => `attestation:${id}`;
  for (const step of checklist) {
    const estimate = step.processingDaysMax ?? step.processingDaysMin;
    if (estimate != null) cursor = addDays(cursor, estimate);
    drafts.push({
      key: stepKey(step.id),
      kind: 'attestation',
      title: step.title,
      why: step.why,
      // No processing time on file → no date. The step keeps its place in the order.
      dueOn: estimate != null ? cursor : null,
      placeOn: cursor,
      programId: null,
      source: step.source,
      dependsOnKeys: step.dependsOnStepIds.map(stepKey),
    });
  }
  const attestationKeys = checklist.map((s) => stepKey(s.id));

  for (const { program, deadline, others } of deadlines) {
    const recheck =
      program.status === 'needs_reverification'
        ? `${PROGRAM_RECHECK_NOTICE} `
        : '';
    const docsKey = `documents:${program.id}`;
    drafts.push({
      key: docsKey,
      kind: 'documents',
      title: `Prepare documents for ${program.name}`,
      why:
        `${recheck}Gather what ${program.university.name}'s program page asks applicants to upload. Wayfare has no verified document list for this program; use the linked page.` +
        (deadline
          ? ` Suggested date: ${DOCUMENTS_BUFFER_DAYS / 7} weeks before the deadline (Wayfare's planning buffer).`
          : ''),
      dueOn: deadline ? addDays(deadline.dueOn, -DOCUMENTS_BUFFER_DAYS) : null,
      programId: program.id,
      source: program.source,
      dependsOnKeys: attestationKeys,
    });
    drafts.push({
      key: `apply:${program.id}`,
      kind: 'application',
      title: `Submit your application: ${program.name}${program.portal ? ` (via ${program.portal.name})` : ''}`,
      why:
        recheck +
        (deadline
          ? `The deadline is ${deadline.dueOn} (${deadline.timezone})${deadline.appliesTo ? ` for ${deadline.appliesTo}` : ''}.` +
            (others.length > 0 ? ` ${SEVERAL_DEADLINES_NOTICE}` : '')
          : 'No verified deadline yet — check the program page and add a reminder.'),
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
  const weekOf = (day: string) =>
    Math.max(1, Math.ceil(daysBetween(today, day) / 7));
  const tasks = drafts.map(({ placeOn, ...d }) => {
    const weekIndex = d.dueOn
      ? weekOf(d.dueOn)
      : placeOn
        ? weekOf(placeOn)
        : lastWeek + 1;
    const atRisk =
      d.dueOn !== null &&
      (d.dueOn < today ||
        (d.kind === 'attestation' &&
          anchor !== null &&
          d.dueOn > addDays(anchor, -DOCUMENTS_BUFFER_DAYS)));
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
