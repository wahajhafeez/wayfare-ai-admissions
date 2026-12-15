import type { AttestationAuthority, TaskKind, TaskStatus } from '@wayfare/shared';

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Blocked',
};

export const TASK_KIND_LABELS: Record<TaskKind, string> = {
  profile: 'Profile',
  english_test: 'English test',
  attestation: 'Attestation',
  documents: 'Documents',
  application: 'Application',
};

export const AUTHORITY_LABELS: Record<AttestationAuthority, string> = {
  university: 'Your university',
  hec: 'HEC',
  ibcc: 'IBCC',
  mofa: 'MOFA',
  embassy: 'Embassy',
  translator: 'Sworn translator',
  notary: 'Notary',
};
