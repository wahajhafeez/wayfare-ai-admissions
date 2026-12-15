import type {
  Completeness,
  CompletenessItemKey,
  DegreeLevel,
  DocumentDto,
  EducationLevel,
  EducationRecord,
  Profile,
  TestScore,
} from '@wayfare/shared';

const SECONDARY: readonly EducationLevel[] = ['matric', 'o_level'];
const HIGHER_SECONDARY: readonly EducationLevel[] = [
  'hssc',
  'a_level',
  'diploma',
];
const PREREQUISITE: Partial<Record<DegreeLevel, readonly EducationLevel[]>> = {
  master: ['bachelor'],
  phd: ['master'],
};

/** A document that has been uploaded and verified (not pending, rejected or deleted). */
export type PresentDocument = Pick<
  DocumentDto,
  'type' | 'educationRecordId' | 'testScoreId'
>;

/**
 * Profile completeness: which checklist items are done. Pure and deterministic.
 * It describes how complete the profile is — it is not, and must never be shown as, an admission score.
 */
export function computeCompleteness(
  profile: Profile,
  records: Pick<EducationRecord, 'id' | 'level'>[],
  scores: Pick<TestScore, 'status'>[],
  documents: PresentDocument[] = [],
): Completeness {
  const has = (levels: readonly EducationLevel[]) =>
    records.some((r) => levels.includes(r.level));

  const items: { key: CompletenessItemKey; done: boolean }[] = [
    {
      key: 'plans',
      done:
        profile.targetDegreeLevel !== null &&
        profile.destinationCountries.length > 0 &&
        profile.targetIntakeYear !== null &&
        profile.targetIntakeSeason !== null,
    },
    { key: 'secondary_education', done: has(SECONDARY) },
    { key: 'higher_secondary_education', done: has(HIGHER_SECONDARY) },
  ];

  const prerequisite = profile.targetDegreeLevel
    ? PREREQUISITE[profile.targetDegreeLevel]
    : undefined;
  if (prerequisite)
    items.push({ key: 'prerequisite_degree', done: has(prerequisite) });

  // A booked test counts: the student has acted on it. "Planned" doesn't yet.
  items.push({
    key: 'english_test',
    done: scores.some((s) => s.status !== 'planned'),
  });

  // Documents. Each qualification needs at least one linked transcript or certificate.
  if (records.length > 0) {
    items.push({
      key: 'academic_documents',
      done: records.every((r) =>
        documents.some((d) => d.educationRecordId === r.id),
      ),
    });
  }
  if (scores.some((s) => s.status === 'taken')) {
    items.push({
      key: 'english_test_report',
      done: documents.some((d) => d.type === 'english_test_report'),
    });
  }
  items.push({
    key: 'passport_document',
    done: documents.some((d) => d.type === 'passport'),
  });

  const done = items.filter((i) => i.done).length;
  return { percent: Math.round((done / items.length) * 100), items };
}
