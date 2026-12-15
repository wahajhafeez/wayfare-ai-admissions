// Shapes untrusted form strings into API input objects. The shared zod schemas validate them.

export const str = (fd: FormData, key: string): string | undefined => {
  const v = fd.get(key);
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
};

/** Empty → undefined (so "required" messages apply); unparseable → NaN (so "Enter a number" applies). */
export const num = (fd: FormData, key: string): number | undefined => {
  const v = str(fd, key);
  return v === undefined ? undefined : Number(v);
};

/** Optional nullable fields: empty means "not stated", which the API stores as null. */
export const strOrNull = (fd: FormData, key: string): string | null => str(fd, key) ?? null;
export const numOrNull = (fd: FormData, key: string): number | null => num(fd, key) ?? null;

export const all = (fd: FormData, key: string): string[] =>
  fd.getAll(key).filter((v): v is string => typeof v === 'string');

/** "185.50" (major units, as an admin types it) → 18550 cents. Empty → null. */
export function moneyToMinor(fd: FormData, key: string): number | null {
  const v = str(fd, key);
  if (v === undefined) return null;
  const n = Number(v.replace(/,/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : Number.NaN;
}

export const sourceFromForm = (fd: FormData) => ({
  url: str(fd, 'url'),
  type: str(fd, 'type'),
  publisher: str(fd, 'publisher'),
  title: str(fd, 'title'),
  confidence: str(fd, 'confidence'),
  lastVerifiedOn: str(fd, 'lastVerifiedOn'),
  nextVerificationDue: str(fd, 'nextVerificationDue'),
  effectiveDate: strOrNull(fd, 'effectiveDate'),
  status: str(fd, 'status'),
});

export const portalFromForm = (fd: FormData) => ({
  name: str(fd, 'name'),
  type: str(fd, 'type'),
  url: str(fd, 'url'),
  instructions: strOrNull(fd, 'instructions'),
  sourceId: str(fd, 'sourceId'),
});

export const universityFromForm = (fd: FormData) => ({
  countryCode: str(fd, 'countryCode'),
  name: str(fd, 'name'),
  city: str(fd, 'city'),
  websiteUrl: strOrNull(fd, 'websiteUrl'),
  defaultPortalId: strOrNull(fd, 'defaultPortalId'),
});

export const programFromForm = (fd: FormData) => ({
  universityId: str(fd, 'universityId'),
  name: str(fd, 'name'),
  degreeLevel: str(fd, 'degreeLevel'),
  field: str(fd, 'field'),
  languagesOfInstruction: all(fd, 'languagesOfInstruction'),
  durationMonths: numOrNull(fd, 'durationMonths'),
  ects: numOrNull(fd, 'ects'),
  tuitionAmountMinor: moneyToMinor(fd, 'tuitionAmount'),
  tuitionCurrency: strOrNull(fd, 'tuitionCurrency'),
  tuitionPeriod: strOrNull(fd, 'tuitionPeriod'),
  tuitionAppliesTo: strOrNull(fd, 'tuitionAppliesTo'),
  intakeSeasons: all(fd, 'intakeSeasons'),
  portalId: strOrNull(fd, 'portalId'),
  programUrl: str(fd, 'programUrl'),
  sourceId: str(fd, 'sourceId'),
  status: str(fd, 'status'),
});

/** The optional matching check (T7). Only the fields of the chosen rule type are read. */
export function ruleFromForm(fd: FormData): Record<string, unknown> | null {
  switch (str(fd, 'ruleType')) {
    case 'degree_level':
      return { type: 'degree_level', minLevel: str(fd, 'ruleMinLevel') ?? 'bachelor' };
    case 'subject':
      return {
        type: 'subject',
        acceptedFields: (str(fd, 'ruleAcceptedFields') ?? '')
          .split(/[,\n]/)
          .map((f) => f.trim())
          .filter(Boolean),
      };
    case 'min_grade':
      return {
        type: 'min_grade',
        scheme: str(fd, 'ruleScheme') ?? 'cgpa',
        minValue: num(fd, 'ruleMinValue'),
        scale: str(fd, 'ruleScheme') === 'percentage' ? null : numOrNull(fd, 'ruleScale'),
      };
    case 'min_duration':
      return { type: 'min_duration', minYears: num(fd, 'ruleMinYears') };
    default:
      return null;
  }
}

export const requirementFromForm = (fd: FormData) => ({
  kind: str(fd, 'kind'),
  description: str(fd, 'description'),
  isMandatory: fd.get('isMandatory') === 'on',
  rule: ruleFromForm(fd),
  sourceId: str(fd, 'sourceId'),
});

export const languageRequirementFromForm = (fd: FormData) => {
  const subs = Object.fromEntries(
    (['listening', 'reading', 'writing', 'speaking'] as const).flatMap((k) => {
      const v = num(fd, `minSubscores.${k}`);
      return v === undefined ? [] : [[k, v]];
    }),
  );
  return {
    test: str(fd, 'test'),
    minOverall: num(fd, 'minOverall'),
    minSubscores: Object.keys(subs).length ? subs : null,
    waiverConditions: strOrNull(fd, 'waiverConditions'),
    sourceId: str(fd, 'sourceId'),
  };
};

export const deadlineFromForm = (fd: FormData) => ({
  kind: str(fd, 'kind'),
  intakeSeason: str(fd, 'intakeSeason'),
  intakeYear: num(fd, 'intakeYear'),
  dueOn: str(fd, 'dueOn'),
  appliesTo: strOrNull(fd, 'appliesTo'),
  timezone: str(fd, 'timezone'),
  sourceId: str(fd, 'sourceId'),
});

export const verifyFromForm = (fd: FormData) => ({
  nextVerificationDue: str(fd, 'nextVerificationDue'),
  note: strOrNull(fd, 'note'),
});

export const conflictFromForm = (fd: FormData) => ({
  entityType: str(fd, 'entityType'),
  entityId: str(fd, 'entityId'),
  field: str(fd, 'field'),
  sourceAId: str(fd, 'sourceAId'),
  valueA: str(fd, 'valueA'),
  sourceBId: str(fd, 'sourceBId'),
  valueB: str(fd, 'valueB'),
  note: strOrNull(fd, 'note'),
});

export const resolveFromForm = (fd: FormData) => ({ resolutionNote: str(fd, 'resolutionNote') });
