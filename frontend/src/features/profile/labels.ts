import type {
  CompletenessItemKey,
  DegreeLevel,
  DestinationCountry,
  EducationLevel,
  EducationRecord,
  EnglishTest,
  GradingScheme,
  IntakeSeason,
  TestScore,
} from '@wayfare/shared';

export const DEGREE_LEVEL_LABELS: Record<DegreeLevel, string> = {
  bachelor: "Bachelor's",
  master: "Master's",
  phd: 'PhD',
};

export const INTAKE_SEASON_LABELS: Record<IntakeSeason, { label: string; hint: string }> = {
  autumn: { label: 'Autumn / winter semester', hint: 'Usually starts September–October' },
  spring: { label: 'Spring / summer semester', hint: 'Usually starts February–April' },
};

export const COUNTRY_NAMES: Record<DestinationCountry, string> = {
  DE: 'Germany', NL: 'Netherlands', AT: 'Austria', BE: 'Belgium', CH: 'Switzerland', CZ: 'Czechia',
  DK: 'Denmark', ES: 'Spain', FI: 'Finland', FR: 'France', HU: 'Hungary', IE: 'Ireland', IT: 'Italy',
  NO: 'Norway', PL: 'Poland', PT: 'Portugal', SE: 'Sweden',
};

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  matric: 'Matric / SSC',
  o_level: 'O Levels',
  hssc: 'Intermediate / HSSC (FSc, ICS, FA, I.Com)',
  a_level: 'A Levels',
  diploma: 'Diploma (e.g. DAE)',
  bachelor: "Bachelor's (BS, BSc, BA, BE…)",
  master: "Master's (MS, MPhil, MSc, MA…)",
  phd: 'PhD',
};

export const GRADING_SCHEME_LABELS: Record<GradingScheme, string> = {
  cgpa: 'CGPA',
  percentage: 'Percentage',
  marks: 'Marks (obtained / total)',
  division: 'Division',
  letter_grades: 'Letter grades per subject',
};

/** Sensible starting scheme per level; the student can change it. */
export const DEFAULT_SCHEME: Record<EducationLevel, GradingScheme> = {
  matric: 'marks',
  o_level: 'letter_grades',
  hssc: 'marks',
  a_level: 'letter_grades',
  diploma: 'marks',
  bachelor: 'cgpa',
  master: 'cgpa',
  phd: 'cgpa',
};

export const LEVELS_WITH_DURATION: readonly EducationLevel[] = ['diploma', 'bachelor', 'master'];

/** Suggestions only — free text is accepted. */
export const AWARDING_BODY_SUGGESTIONS = [
  'Federal Board (FBISE)',
  'BISE Lahore',
  'BISE Rawalpindi',
  'BISE Gujranwala',
  'BISE Faisalabad',
  'BISE Multan',
  'BISE Peshawar',
  'BSEK Karachi',
  'BIEK Karachi',
  'Aga Khan University Examination Board',
  'Cambridge (CAIE)',
  'Pearson Edexcel',
];

export const ENGLISH_TEST_LABELS: Record<EnglishTest, string> = {
  ielts_academic: 'IELTS Academic',
  toefl_ibt: 'TOEFL iBT',
  pte_academic: 'PTE Academic',
  duolingo: 'Duolingo English Test',
};

export const TEST_STATUS_LABELS: Record<TestScore['status'], string> = {
  taken: 'Taken — I have my result',
  booked: 'Booked — I have a test date',
  planned: 'Planned — not booked yet',
};

export function completenessLabel(key: CompletenessItemKey, target: DegreeLevel | null): string {
  switch (key) {
    case 'plans':
      return 'Your study plans';
    case 'secondary_education':
      return 'Secondary school (Matric or O Levels)';
    case 'higher_secondary_education':
      return 'Higher secondary (Intermediate, A Levels or diploma)';
    case 'prerequisite_degree':
      return target === 'phd' ? "Your master's degree" : "Your bachelor's degree";
    case 'english_test':
      return 'English test (taken or booked)';
    case 'academic_documents':
      return 'A transcript or certificate for each qualification';
    case 'english_test_report':
      return 'Your English test report';
    case 'passport_document':
      return 'Passport scan';
  }
}

/** Where the student fixes each missing item. */
export const COMPLETENESS_HREF: Record<CompletenessItemKey, string> = {
  plans: '/profile#plans',
  secondary_education: '/profile#education',
  higher_secondary_education: '/profile#education',
  prerequisite_degree: '/profile#education',
  english_test: '/profile#english',
  academic_documents: '/documents',
  english_test_report: '/documents',
  passport_document: '/documents',
};

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));

/** Shows a grade the way the student's document states it. */
export function formatGrade(r: Pick<EducationRecord, 'gradingScheme' | 'gradeValue' | 'gradeScale' | 'division' | 'subjects'>): string {
  switch (r.gradingScheme) {
    case 'cgpa':
      return `CGPA ${r.gradeValue?.toFixed(2)} / ${r.gradeScale?.toFixed(2)}`;
    case 'percentage':
      return `${fmt(r.gradeValue ?? 0)}%`;
    case 'marks':
      return `${fmt(r.gradeValue ?? 0)} / ${fmt(r.gradeScale ?? 0)} marks`;
    case 'division':
      return r.division ? `${r.division[0]!.toUpperCase()}${r.division.slice(1)} division` : '—';
    case 'letter_grades':
      return r.subjects.map((s) => s.grade).filter(Boolean).join(', ') || '—';
  }
}
