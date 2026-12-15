import {
  CONFLICT_MESSAGE,
  type Deadline,
  type EducationLevel,
  type EducationRecord,
  type LanguageRequirement,
  type MatchBucket,
  type MatchItem,
  type MatchVerdict,
  type Profile,
  type ProgramDetail,
  type Requirement,
  type RequirementRule,
  type SubscoreKey,
  type TestScore,
} from '@wayfare/shared';

// Deterministic matching (T7, decision D8). Pure functions: same profile + same catalog = same
// result. Every check returns meets / does_not_meet / uncertain with a plain reason. Grades are
// compared only on the same scheme and scale; tests only against the same test. Never a score.

const LEVEL_ORDER: EducationLevel[] = [
  'matric',
  'o_level',
  'hssc',
  'a_level',
  'diploma',
  'bachelor',
  'master',
  'phd',
];
const rank = (l: EducationLevel) => LEVEL_ORDER.indexOf(l);
const TEST_NAMES = {
  ielts_academic: 'IELTS Academic',
  toefl_ibt: 'TOEFL iBT',
  pte_academic: 'PTE Academic',
  duolingo: 'Duolingo',
} as const;
const fmt = (n: number) => String(Number(n.toFixed(2)));

export interface StudentFacts {
  profile: Profile;
  educationRecords: EducationRecord[];
  testScores: TestScore[];
}

/** The qualification a program builds on: the highest bachelor's or above for master's/PhD. */
export function prerequisiteRecord(
  facts: StudentFacts,
): EducationRecord | null {
  const target = facts.profile.targetDegreeLevel;
  const minLevel: EducationLevel = target === 'bachelor' ? 'hssc' : 'bachelor';
  const candidates = facts.educationRecords
    .filter((r) => rank(r.level) >= rank(minLevel))
    .sort(
      (a, b) =>
        rank(b.level) - rank(a.level) || (a.status === 'completed' ? -1 : 1),
    );
  return candidates[0] ?? null;
}

type Check = { verdict: MatchVerdict; reason: string };

export function checkRule(
  rule: RequirementRule,
  record: EducationRecord | null,
): Check {
  if (!record) {
    return {
      verdict: 'uncertain',
      reason: 'Add the qualification this program builds on to your profile.',
    };
  }
  const inProgress = record.status === 'in_progress';
  switch (rule.type) {
    case 'degree_level': {
      if (rank(record.level) < rank(rule.minLevel)) {
        return {
          verdict: 'does_not_meet',
          reason: `The program asks for a ${rule.minLevel}'s degree; your highest qualification on file is lower.`,
        };
      }
      return inProgress
        ? {
            verdict: 'uncertain',
            reason: `Your ${record.level}'s is still in progress — it counts once you complete it.`,
          }
        : {
            verdict: 'meets',
            reason: `You have a completed ${record.level}'s degree.`,
          };
    }
    case 'subject': {
      const field = record.fieldOfStudy?.trim().toLowerCase();
      if (!field)
        return {
          verdict: 'uncertain',
          reason:
            'Add your field of study to your qualification so this can be checked.',
        };
      const hit = rule.acceptedFields.find((a) => {
        const accepted = a.toLowerCase();
        return field.includes(accepted) || accepted.includes(field);
      });
      return hit
        ? {
            verdict: 'meets',
            reason: `Your degree in ${record.fieldOfStudy} matches “${hit}”, which the program lists.`,
          }
        : {
            verdict: 'uncertain',
            reason: `${record.fieldOfStudy} isn't on the program's list (${rule.acceptedFields.join(', ')}). Programs decide case by case whether a subject is related.`,
          };
    }
    case 'min_grade': {
      if (record.gradingScheme !== rule.scheme || record.gradeValue === null) {
        const stated =
          rule.scheme === 'cgpa' ? `CGPA ${fmt(rule.minValue)} / ${fmt(rule.scale ?? 0)}` : `${fmt(rule.minValue)}%`;
        return {
          verdict: 'uncertain',
          reason: `The program states its minimum as ${stated}; your grade is recorded differently. Wayfare never converts grades.`,
        };
      }
      if (rule.scheme === 'cgpa' && record.gradeScale !== rule.scale) {
        return {
          verdict: 'uncertain',
          reason: `The minimum is on a ${fmt(rule.scale ?? 0)}-point scale and your CGPA is on a ${fmt(record.gradeScale ?? 0)}-point scale. Wayfare never converts grades.`,
        };
      }
      const mine =
        rule.scheme === 'cgpa'
          ? `${fmt(record.gradeValue)} / ${fmt(record.gradeScale ?? 0)}`
          : `${fmt(record.gradeValue)}%`;
      const theirs =
        rule.scheme === 'cgpa'
          ? `${fmt(rule.minValue)} / ${fmt(rule.scale ?? 0)}`
          : `${fmt(rule.minValue)}%`;
      if (record.gradeValue >= rule.minValue) {
        return inProgress
          ? {
              verdict: 'uncertain',
              reason: `Your current ${mine} is at or above ${theirs}, but your degree isn't finished yet.`,
            }
          : {
              verdict: 'meets',
              reason: `Your ${mine} is at or above the minimum ${theirs}.`,
            };
      }
      return {
        verdict: 'does_not_meet',
        reason: `Your ${mine} is below the minimum ${theirs}.`,
      };
    }
    case 'min_duration': {
      if (record.durationYears === null) {
        return {
          verdict: 'uncertain',
          reason:
            'Add your programme length (years) to your qualification so this can be checked.',
        };
      }
      return record.durationYears >= rule.minYears
        ? {
            verdict: 'meets',
            reason: `Your ${record.durationYears}-year degree meets the ${rule.minYears}-year minimum.`,
          }
        : {
            verdict: 'does_not_meet',
            reason: `The program asks for at least ${rule.minYears} years of study; your degree is ${record.durationYears} years.`,
          };
    }
  }
}

export function checkRequirement(
  req: Requirement,
  record: EducationRecord | null,
): Check {
  if (!req.rule) {
    return {
      verdict: 'uncertain',
      reason: `Not turned into an automatic check yet. The source says: “${req.description}”`,
    };
  }
  return checkRule(req.rule, record);
}

/** TOEFL iBT moved from a 0–120 to a 1–6 scale in January 2026; never compare across scales. */
const toeflScale = (n: number) => (n <= 6 ? 'band' : 'points');

function meetsMinimum(
  score: TestScore,
  req: LanguageRequirement,
): { ok: boolean; gaps: string[]; comparable: boolean } {
  if (score.overall === null) return { ok: false, gaps: [], comparable: false };
  if (
    req.test === 'toefl_ibt' &&
    toeflScale(score.overall) !== toeflScale(req.minOverall)
  ) {
    return { ok: false, gaps: [], comparable: false };
  }
  const gaps: string[] = [];
  if (score.overall < req.minOverall)
    gaps.push(`overall ${fmt(score.overall)} (needs ${fmt(req.minOverall)})`);
  for (const [k, min] of Object.entries(req.minSubscores ?? {}) as [
    SubscoreKey,
    number,
  ][]) {
    const mine = score.subscores?.[k];
    if (mine === undefined) return { ok: false, gaps, comparable: false };
    if (mine < min) gaps.push(`${k} ${fmt(mine)} (needs ${fmt(min)})`);
  }
  return { ok: gaps.length === 0, gaps, comparable: true };
}

/** One item for the program's English requirement: any accepted test that meets its minimum is enough. */
export function checkEnglish(
  reqs: LanguageRequirement[],
  scores: TestScore[],
): Check | null {
  if (reqs.length === 0) return null;
  const accepted = reqs
    .map((r) => `${TEST_NAMES[r.test]} ${fmt(r.minOverall)}`)
    .join(' or ');
  const waiver = reqs.find((r) => r.waiverConditions)?.waiverConditions;
  const orWaiver = (check: Check): Check =>
    waiver && check.verdict === 'does_not_meet'
      ? {
          verdict: 'uncertain',
          reason: `${check.reason} The program may waive the test: ${waiver}`,
        }
      : check;

  const taken = scores.filter((s) => s.status === 'taken');
  let best: Check | null = null;
  for (const req of reqs) {
    for (const score of taken.filter((s) => s.test === req.test)) {
      const result = meetsMinimum(score, req);
      if (result.ok)
        return {
          verdict: 'meets',
          reason: `Your ${TEST_NAMES[req.test]} result meets the minimum (${fmt(req.minOverall)} overall).`,
        };
      if (result.comparable) {
        best ??= {
          verdict: 'does_not_meet',
          reason: `Your ${TEST_NAMES[req.test]} is below the minimum: ${result.gaps.join(', ')}.`,
        };
      } else {
        best ??= {
          verdict: 'uncertain',
          reason: `Your ${TEST_NAMES[req.test]} result can't be compared with the minimum (missing section scores or a different score scale).`,
        };
      }
    }
  }
  if (best) return orWaiver(best);
  if (
    scores.some(
      (s) =>
        (s.status === 'booked' || s.status === 'planned') &&
        reqs.some((r) => r.test === s.test),
    )
  ) {
    return {
      verdict: 'uncertain',
      reason: `Your accepted test is booked or planned. The program asks for ${accepted}.`,
    };
  }
  if (taken.length > 0) {
    return {
      verdict: 'uncertain',
      reason: `This program lists ${accepted}. Your test isn't on that list, and Wayfare doesn't convert between tests.`,
    };
  }
  return orWaiver({
    verdict: 'does_not_meet',
    reason: `No English test result yet. The program asks for ${accepted}.`,
  });
}

/** A conflicting source makes any verdict uncertain; the student sees why. */
function withSourceState(item: MatchItem): MatchItem {
  if (item.source.hasConflict) {
    return {
      ...item,
      verdict: 'uncertain',
      reason: `${CONFLICT_MESSAGE}. ${item.reason}`,
    };
  }
  if (item.source.isStale) {
    return {
      ...item,
      reason: `${item.reason} (Source due for re-verification — check it before relying on this.)`,
    };
  }
  return item;
}

export function evaluateProgram(
  facts: StudentFacts,
  program: ProgramDetail,
): MatchItem[] {
  const record = prerequisiteRecord(facts);
  const items: MatchItem[] = program.requirements.map((req) => {
    const c = checkRequirement(req, record);
    return withSourceState({
      key: req.id,
      label:
        req.description.length > 80
          ? `${req.description.slice(0, 77)}…`
          : req.description,
      verdict: c.verdict,
      reason: c.reason,
      isMandatory: req.isMandatory,
      source: req.source,
    });
  });
  const english = checkEnglish(program.languageRequirements, facts.testScores);
  const firstLang = program.languageRequirements[0];
  if (english && firstLang) {
    items.push(
      withSourceState({
        key: 'english',
        label: 'English language',
        verdict: english.verdict,
        reason: english.reason,
        isMandatory: true,
        source:
          program.languageRequirements.find((r) => r.source.hasConflict)
            ?.source ?? firstLang.source,
      }),
    );
  }
  return items;
}

/** Highly: every mandatory check met (and there is at least one). Not yet: any mandatory miss. */
export function bucketFor(items: MatchItem[]): MatchBucket {
  const mandatory = items.filter((i) => i.isMandatory);
  if (mandatory.some((i) => i.verdict === 'does_not_meet'))
    return 'not_yet_compatible';
  if (mandatory.length > 0 && mandatory.every((i) => i.verdict === 'meets'))
    return 'highly_compatible';
  return 'potentially_compatible';
}

export function countVerdicts(items: MatchItem[]) {
  return {
    meets: items.filter((i) => i.verdict === 'meets').length,
    does_not_meet: items.filter((i) => i.verdict === 'does_not_meet').length,
    uncertain: items.filter((i) => i.verdict === 'uncertain').length,
  };
}

/** Application deadlines for the student's intake: the next one, and whether all have passed. */
export function intakeDeadlines(
  deadlines: Deadline[],
  profile: Profile,
  today: string,
): { next: Deadline | null; allPassed: boolean } {
  const relevant = deadlines.filter(
    (d) =>
      d.kind === 'application' &&
      (profile.targetIntakeSeason === null ||
        d.intakeSeason === profile.targetIntakeSeason) &&
      (profile.targetIntakeYear === null ||
        d.intakeYear === profile.targetIntakeYear),
  );
  const upcoming = relevant
    .filter((d) => d.dueOn >= today)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  return {
    next: upcoming[0] ?? null,
    allPassed: relevant.length > 0 && upcoming.length === 0,
  };
}

/** What a student must add before matching means anything. */
export function missingForMatching(facts: StudentFacts): string[] {
  const missing: string[] = [];
  if (!facts.profile.targetDegreeLevel)
    missing.push('Your study plans (degree level, countries, intake)');
  else if (!prerequisiteRecord(facts)) {
    missing.push(
      facts.profile.targetDegreeLevel === 'bachelor'
        ? 'Your higher secondary qualification'
        : "Your bachelor's degree",
    );
  }
  return missing;
}
