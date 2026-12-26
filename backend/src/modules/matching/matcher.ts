import {
  CONFLICT_MESSAGE,
  PROGRAM_RECHECK_NOTICE,
  toeflScaleOf,
  toeflScaleOfScore,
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
const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
/** True when `phrase` appears in `haystack` as consecutive whole words. */
function containsPhrase(haystack: string[], phrase: string[]): boolean {
  if (phrase.length === 0) return false;
  for (let i = 0; i + phrase.length <= haystack.length; i++) {
    if (phrase.every((w, j) => haystack[i + j] === w)) return true;
  }
  return false;
}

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
      // Whole words only, and only "the listed subject appears in the student's field":
      // "Art" must not match "Artificial Intelligence", nor "Computer" match "Computer Science".
      const fieldWords = words(field);
      const hit = rule.acceptedFields.find((a) =>
        containsPhrase(fieldWords, words(a)),
      );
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
          rule.scheme === 'cgpa'
            ? `CGPA ${fmt(rule.minValue)} / ${fmt(rule.scale ?? 0)}`
            : `${fmt(rule.minValue)}%`;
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


function meetsMinimum(
  score: TestScore,
  req: LanguageRequirement,
): { ok: boolean; gaps: string[]; comparable: boolean } {
  if (score.overall === null) return { ok: false, gaps: [], comparable: false };
  // TOEFL iBT moved from 0–120 to 1–6 on 21 Jan 2026. The score's scale follows its test date
  // (the same rule its validation used); a requirement has no date, so its number decides. A score
  // and a requirement on different scales are never compared or converted (ADR-008).
  if (
    req.test === 'toefl_ibt' &&
    toeflScaleOfScore(score.overall, score.testDate) !==
      toeflScaleOf(req.minOverall)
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

const subscoreKey = (r: LanguageRequirement) =>
  Object.entries(r.minSubscores ?? {})
    .map(([k, v]) => `${k}:${v}`)
    .sort((a, b) => a.localeCompare(b))
    .join(',');
const minimumsDiffer = (a: LanguageRequirement, b: LanguageRequirement) =>
  a.minOverall !== b.minOverall || subscoreKey(a) !== subscoreKey(b);

/**
 * One item for the program's English requirement. Different tests are alternatives: any accepted
 * test that meets its minimum is enough. Several rows for the SAME test with different minimums
 * are not alternatives (they are tracks, applicant groups or disagreeing pages), so the student
 * only "meets" when every stated minimum is met; otherwise it is uncertain and says why
 * (product rule 2: never resolved silently).
 */
export function checkEnglish(
  reqs: LanguageRequirement[],
  scores: TestScore[],
): Check | null {
  if (reqs.length === 0) return null;
  const accepted = [
    ...new Set(reqs.map((r) => `${TEST_NAMES[r.test]} ${fmt(r.minOverall)}`)),
  ].join(' or ');
  const waiver = reqs.find((r) => r.waiverConditions)?.waiverConditions;
  const orWaiver = (check: Check): Check =>
    waiver && check.verdict === 'does_not_meet'
      ? {
          verdict: 'uncertain',
          reason: `${check.reason} The program may waive the test: ${waiver}`,
        }
      : check;

  const byTest = new Map<LanguageRequirement['test'], LanguageRequirement[]>();
  for (const r of reqs) byTest.set(r.test, [...(byTest.get(r.test) ?? []), r]);

  const taken = scores.filter((s) => s.status === 'taken');
  let best: Check | null = null;
  for (const [test, rows] of byTest) {
    const first = rows[0];
    if (!first) continue;
    const disagree = rows.some((r) => minimumsDiffer(r, first));
    const stated = [...new Set(rows.map((r) => fmt(r.minOverall)))].join(
      ' and ',
    );
    for (const score of taken.filter((s) => s.test === test)) {
      const results = rows.map((r) => meetsMinimum(score, r));
      const met = results.filter((r) => r.ok).length;
      if (met === rows.length)
        return {
          verdict: 'meets',
          reason: disagree
            ? `Your ${TEST_NAMES[test]} result meets every minimum the program lists (${stated} overall).`
            : `Your ${TEST_NAMES[test]} result meets the minimum (${fmt(first.minOverall)} overall).`,
        };
      if (met > 0) {
        // Meets one stated minimum but not another: Wayfare can't tell which applies.
        const partial: Check = {
          verdict: 'uncertain',
          reason: `The program lists more than one ${TEST_NAMES[test]} minimum (${stated} overall) and your result meets only some of them. Check on the source which one applies to you.`,
        };
        if (!best || best.verdict === 'does_not_meet') best = partial;
        continue;
      }
      const comparable = results.find((r) => r.comparable);
      if (comparable) {
        best ??= {
          verdict: 'does_not_meet',
          reason: `Your ${TEST_NAMES[test]} is below the minimum: ${comparable.gaps.join(', ')}.`,
        };
      } else {
        best ??= {
          verdict: 'uncertain',
          reason: `Your ${TEST_NAMES[test]} result can't be compared with the minimum (missing section scores or a different score scale).`,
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
  // A source of this program changed and nobody has re-checked the facts yet: nothing is confirmed.
  if (program.status === 'needs_reverification') {
    return items.map((item) => ({
      ...item,
      verdict: 'uncertain',
      reason: `${PROGRAM_RECHECK_NOTICE} Before the change: ${item.reason}`,
    }));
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

/**
 * Application deadlines for the student's intake: the next one, the other upcoming ones, and
 * whether all have passed. A program can list several (per applicant group, `appliesTo`); Wayfare
 * does not know which group the student is in, so it plans for the earliest and shows the rest.
 */
export function intakeDeadlines(
  deadlines: Deadline[],
  profile: Profile,
  today: string,
): { next: Deadline | null; others: Deadline[]; allPassed: boolean } {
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
    others: upcoming.slice(1),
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
