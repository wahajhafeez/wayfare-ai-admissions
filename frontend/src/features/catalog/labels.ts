import type {
  ConflictEntityType,
  DeadlineKind,
  PortalType,
  ProgramStatus,
  RequirementKind,
  SourceType,
  VerificationAction,
} from '@wayfare/shared';

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  official_university: '1 · Official university page',
  official_government: '2 · Government / education ministry',
  official_portal: '3 · Official application portal',
  official_scholarship: '4 · Official scholarship provider',
  embassy: '5 · Embassy / immigration',
  institutional: '6 · Recognized institution',
  secondary: '7 · Secondary (only if nothing official)',
};

export const PORTAL_TYPE_LABELS: Record<PortalType, string> = {
  uni_assist: 'Uni-Assist',
  studielink: 'Studielink',
  campus_france: 'Campus France',
  direct: 'University’s own portal',
};

export const PROGRAM_STATUS_TAGS: Record<ProgramStatus, { tone: 'ok' | 'progress' | 'attention'; label: string }> = {
  active: { tone: 'ok', label: 'Active' },
  needs_reverification: { tone: 'attention', label: 'Needs re-verification' },
  retired: { tone: 'progress', label: 'Retired' },
};

export const REQUIREMENT_KIND_LABELS: Record<RequirementKind, string> = {
  degree_level: 'Degree level',
  min_grade: 'Minimum grade',
  subject_background: 'Subject background',
  credits: 'Credits in an area',
  document: 'Document',
  aps: 'APS certificate',
  other: 'Other',
};

export const DEADLINE_KIND_LABELS: Record<DeadlineKind, string> = {
  application: 'Application',
  documents: 'Documents',
  aps: 'APS',
  scholarship: 'Scholarship',
};

export const LANGUAGE_LABELS = { en: 'English', de: 'German', nl: 'Dutch' } as const;
export const INTAKE_LABELS = { spring: 'Spring / summer', autumn: 'Autumn / winter' } as const;
export const TEST_LABELS = {
  ielts_academic: 'IELTS Academic',
  toefl_ibt: 'TOEFL iBT',
  pte_academic: 'PTE Academic',
  duolingo: 'Duolingo',
} as const;

/** "€18,500.00 / year" — amounts are integer cents, shown as the source states them. */
export function formatTuition(p: {
  tuitionAmountMinor: number | null;
  tuitionCurrency: string | null;
  tuitionPeriod: string | null;
}): string {
  if (p.tuitionAmountMinor === null) return 'Not stated by the source';
  if (p.tuitionAmountMinor === 0) return 'No tuition';
  const amount = new Intl.NumberFormat('en', {
    style: 'currency',
    currency: p.tuitionCurrency ?? 'EUR',
  }).format(p.tuitionAmountMinor / 100);
  return p.tuitionPeriod ? `${amount} / ${p.tuitionPeriod}` : amount;
}

export const VERIFICATION_ACTION_LABELS: Record<VerificationAction, string> = {
  created: 'Created',
  updated: 'Edited',
  retired: 'Retired',
  verified: 'Re-verified',
  baseline_recorded: 'First automatic check',
  change_detected: 'Page changed',
  check_failed: 'Automatic check failed',
  unreachable: 'Marked unreachable',
  conflict_flagged: 'Conflict flagged',
  conflict_resolved: 'Conflict resolved',
};

export const ENTITY_LABELS: Record<ConflictEntityType | 'source' | 'attestation_step', string> = {
  source: 'Source',
  attestation_step: 'Attestation step',
  application_portal: 'Portal',
  program: 'Program',
  requirement: 'Requirement',
  language_requirement: 'English requirement',
  deadline: 'Deadline',
};
