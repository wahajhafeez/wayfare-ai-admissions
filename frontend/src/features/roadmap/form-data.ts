import { all, num, numOrNull, str, strOrNull } from '@/features/catalog/form-data';

// Admin attestation forms → API input. The shared zod schemas validate the result.

const lines = (fd: FormData, key: string): string[] =>
  (str(fd, key) ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

const csv = (fd: FormData, key: string): string[] =>
  (str(fd, key) ?? '')
    .split(',')
    .map((l) => l.trim())
    .filter(Boolean);

/** An empty list means "any", so the condition is left out rather than sent empty. */
const listOrUndefined = <T>(values: T[]): T[] | undefined => (values.length ? values : undefined);

export const attestationStepFromForm = (fd: FormData) => ({
  authority: str(fd, 'authority'),
  title: str(fd, 'title'),
  why: str(fd, 'why'),
  requiredDocuments: lines(fd, 'requiredDocuments'),
  officialUrl: strOrNull(fd, 'officialUrl'),
  processingDaysMin: numOrNull(fd, 'processingDaysMin'),
  processingDaysMax: numOrNull(fd, 'processingDaysMax'),
  feeNote: strOrNull(fd, 'feeNote'),
  sourceId: str(fd, 'sourceId'),
});

export const attestationRuleFromForm = (fd: FormData) => ({
  stepId: str(fd, 'stepId'),
  sequence: num(fd, 'sequence'),
  dependsOnStepIds: all(fd, 'dependsOnStepIds'),
  activeFrom: strOrNull(fd, 'activeFrom'),
  activeTo: strOrNull(fd, 'activeTo'),
  conditions: {
    educationLevels: listOrUndefined(all(fd, 'educationLevels')),
    awardingBodyIncludes: listOrUndefined(csv(fd, 'awardingBodyIncludes')),
    targetDegreeLevels: listOrUndefined(all(fd, 'targetDegreeLevels')),
    destinationCountries: listOrUndefined(all(fd, 'destinationCountries')),
    portalTypes: listOrUndefined(all(fd, 'portalTypes')),
  },
});
