import type {
  CatalogCountry,
  Country,
  Deadline,
  DeadlineInput,
  LanguageRequirement,
  LanguageRequirementInput,
  Portal,
  PortalInput,
  ProgramDetail,
  ProgramInput,
  ProgramSummary,
  Requirement,
  RequirementInput,
  SourceRef,
  University,
} from '@wayfare/shared';
import type {
  CountryRow,
  DeadlineRow,
  LanguageRequirementRow,
  PortalRow,
  RequirementRow,
} from '../../database/schema/index.js';
import type {
  DeadlineValues,
  LanguageRequirementValues,
  PortalValues,
  ProgramDetailRow,
  ProgramListRow,
  ProgramValues,
  RequirementValues,
  UniversityListRow,
} from './catalog.repository.js';

/** Source refs are looked up in one batch; a missing ref means the FK was violated, which can't happen. */
export type Refs = Map<string, SourceRef>;
const ref = (refs: Refs, sourceId: string): SourceRef => {
  const found = refs.get(sourceId);
  if (!found)
    throw new Error(`Source ${sourceId} missing for a fact that cites it`);
  return found;
};

// The DB returns char(2) as string; the catalog only ever holds the seeded codes.
const code = (iso2: string) => iso2 as CatalogCountry;

export function toCountry(row: CountryRow): Country {
  return {
    id: row.id,
    code: code(row.iso2),
    name: row.name,
    isActiveDestination: row.isActiveDestination,
  };
}

export function toPortal(row: PortalRow, refs: Refs): Portal {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    url: row.url,
    instructions: row.instructions,
    source: ref(refs, row.sourceId),
  };
}

export function toUniversity(row: UniversityListRow): University {
  const u = row.university;
  return {
    id: u.id,
    country: { code: code(row.countryCode), name: row.countryName },
    name: u.name,
    city: u.city,
    websiteUrl: u.websiteUrl,
    defaultPortal:
      u.defaultPortalId && row.portalName
        ? { id: u.defaultPortalId, name: row.portalName }
        : null,
    programCount: Number(row.programCount),
  };
}

export function toProgramSummary(
  row: ProgramListRow,
  refs: Refs,
): ProgramSummary {
  const p = row.program;
  return {
    id: p.id,
    name: p.name,
    degreeLevel: p.degreeLevel,
    field: p.field,
    status: p.status,
    university: {
      id: row.university.id,
      name: row.university.name,
      city: row.university.city,
      countryCode: code(row.countryCode),
    },
    source: ref(refs, p.sourceId),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function toRequirement(row: RequirementRow, refs: Refs): Requirement {
  return {
    id: row.id,
    kind: row.kind,
    description: row.description,
    isMandatory: row.isMandatory,
    rule: row.rule ?? null,
    source: ref(refs, row.sourceId),
  };
}

export function toLanguageRequirement(
  row: LanguageRequirementRow,
  refs: Refs,
): LanguageRequirement {
  return {
    id: row.id,
    test: row.test,
    minOverall: row.minOverall,
    minSubscores: row.minSubscores ?? null,
    waiverConditions: row.waiverConditions,
    source: ref(refs, row.sourceId),
  };
}

export function toDeadline(row: DeadlineRow, refs: Refs): Deadline {
  return {
    id: row.id,
    kind: row.kind,
    intakeSeason: row.intakeSeason,
    intakeYear: row.intakeYear,
    dueOn: row.dueOn,
    appliesTo: row.appliesTo,
    timezone: row.timezone,
    source: ref(refs, row.sourceId),
  };
}

export function toProgramDetail(
  row: ProgramDetailRow,
  facts: {
    requirements: RequirementRow[];
    languageRequirements: LanguageRequirementRow[];
    deadlines: DeadlineRow[];
  },
  refs: Refs,
): ProgramDetail {
  const p = row.program;
  return {
    ...toProgramSummary(row, refs),
    languagesOfInstruction: p.languagesOfInstruction,
    durationMonths: p.durationMonths,
    ects: p.ects,
    tuitionAmountMinor: p.tuitionAmountMinor,
    tuitionCurrency: p.tuitionCurrency,
    tuitionPeriod: p.tuitionPeriod,
    tuitionAppliesTo: p.tuitionAppliesTo,
    intakeSeasons: p.intakeSeasons,
    portal:
      p.portalId && row.portalName
        ? { id: p.portalId, name: row.portalName }
        : null,
    programUrl: p.programUrl,
    requirements: facts.requirements.map((r) => toRequirement(r, refs)),
    languageRequirements: facts.languageRequirements.map((r) =>
      toLanguageRequirement(r, refs),
    ),
    deadlines: facts.deadlines.map((d) => toDeadline(d, refs)),
  };
}

// ─── Input → row values (optional inputs become explicit nulls: PUT replaces the record) ───

export const toPortalValues = (i: PortalInput): PortalValues => ({
  name: i.name,
  type: i.type,
  url: i.url,
  instructions: i.instructions ?? null,
  sourceId: i.sourceId,
});

export const toProgramValues = (
  i: ProgramInput,
  status: ProgramValues['status'] = 'active',
): ProgramValues => ({
  universityId: i.universityId,
  name: i.name,
  degreeLevel: i.degreeLevel,
  field: i.field,
  languagesOfInstruction: i.languagesOfInstruction,
  durationMonths: i.durationMonths ?? null,
  ects: i.ects ?? null,
  tuitionAmountMinor: i.tuitionAmountMinor ?? null,
  tuitionCurrency: i.tuitionCurrency ?? null,
  tuitionPeriod: i.tuitionPeriod ?? null,
  tuitionAppliesTo: i.tuitionAppliesTo ?? null,
  intakeSeasons: i.intakeSeasons,
  portalId: i.portalId ?? null,
  programUrl: i.programUrl,
  status,
  sourceId: i.sourceId,
});

export const toRequirementValues = (
  i: RequirementInput,
): RequirementValues => ({
  kind: i.kind,
  description: i.description,
  isMandatory: i.isMandatory,
  rule: i.rule ?? null,
  sourceId: i.sourceId,
});

export const toLanguageRequirementValues = (
  i: LanguageRequirementInput,
): LanguageRequirementValues => {
  const subs = Object.fromEntries(
    Object.entries(i.minSubscores ?? {}).filter(([, v]) => v !== undefined),
  );
  return {
    test: i.test,
    minOverall: i.minOverall,
    minSubscores: Object.keys(subs).length ? subs : null,
    waiverConditions: i.waiverConditions ?? null,
    sourceId: i.sourceId,
  };
};

export const toDeadlineValues = (i: DeadlineInput): DeadlineValues => ({
  kind: i.kind,
  intakeSeason: i.intakeSeason,
  intakeYear: i.intakeYear,
  dueOn: i.dueOn,
  appliesTo: i.appliesTo ?? null,
  timezone: i.timezone,
  sourceId: i.sourceId,
});
