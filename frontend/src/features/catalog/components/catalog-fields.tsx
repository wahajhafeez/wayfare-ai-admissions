import {
  CONFIDENCE_LEVELS,
  DEADLINE_KINDS,
  DEFAULT_REVERIFY_DAYS,
  DEGREE_LEVELS,
  ENGLISH_TESTS,
  INSTRUCTION_LANGUAGES,
  INTAKE_SEASONS,
  PORTAL_TYPES,
  PROGRAM_STATUSES,
  REQUIREMENT_KINDS,
  SOURCE_STATUSES,
  SOURCE_TYPES,
  SUBSCORE_KEYS,
  TUITION_PERIODS,
  type Country,
  type Deadline,
  type LanguageRequirement,
  type Portal,
  type ProgramDetail,
  type Requirement,
  type Source,
  type University,
} from '@wayfare/shared';
import {
  DEADLINE_KIND_LABELS,
  INTAKE_LABELS,
  LANGUAGE_LABELS,
  PORTAL_TYPE_LABELS,
  PROGRAM_STATUS_TAGS,
  REQUIREMENT_KIND_LABELS,
  SOURCE_TYPE_LABELS,
  TEST_LABELS,
} from '../labels';
import { FormCheckbox, FormCheckboxes, FormSelect, FormText, FormTextarea } from './fields';

// Field groups for the admin catalog forms. Server components: they only lay out client fields.

const day = (d: Date) => d.toISOString().slice(0, 10);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
const Row = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>;

/** Sources a fact may cite: anything not retired. */
export function SourceSelect({ sources, value }: { sources: Source[]; value?: string | undefined }) {
  const citable = sources.filter((s) => s.status !== 'retired' || s.id === value);
  return (
    <FormSelect
      label="Source"
      name="sourceId"
      defaultValue={value ?? ''}
      hint={citable.length ? 'The official page this comes from.' : 'Add a source first (Admin → Sources).'}
    >
      <option value="" disabled>
        Choose…
      </option>
      {citable.map((s) => (
        <option key={s.id} value={s.id}>
          {s.title} — {s.publisher}
          {s.isStale ? ' (stale)' : ''}
        </option>
      ))}
    </FormSelect>
  );
}

export function SourceFields({ source }: { source?: Source | undefined }) {
  const now = new Date();
  return (
    <>
      <FormText label="Link (https)" name="url" type="url" defaultValue={source?.url} placeholder="https://" />
      <Row>
        <FormText label="Publisher" name="publisher" defaultValue={source?.publisher} hint="e.g. TU Delft, DAAD, HEC" />
        <FormSelect label="Type (priority)" name="type" defaultValue={source?.type ?? 'official_university'}>
          {SOURCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {SOURCE_TYPE_LABELS[t]}
            </option>
          ))}
        </FormSelect>
      </Row>
      <FormText label="Page title" name="title" defaultValue={source?.title} />
      <Row>
        <FormText
          label="Verified on"
          name="lastVerifiedOn"
          type="date"
          defaultValue={source ? source.lastVerifiedAt.slice(0, 10) : day(now)}
          hint="The day you checked the page yourself."
        />
        <FormText
          label="Re-verify by"
          name="nextVerificationDue"
          type="date"
          defaultValue={source ? source.nextVerificationDue.slice(0, 10) : day(new Date(now.getTime() + DEFAULT_REVERIFY_DAYS * 86_400_000))}
          hint="Deadlines, tuition and language rules: keep this short."
        />
      </Row>
      <Row>
        <FormSelect label="Confidence" name="confidence" defaultValue={source?.confidence ?? 'high'}>
          {CONFIDENCE_LEVELS.map((c) => (
            <option key={c} value={c}>
              {cap(c)}
            </option>
          ))}
        </FormSelect>
        <FormText label="Effective date (optional)" name="effectiveDate" type="date" defaultValue={source?.effectiveDate ?? ''} />
      </Row>
      {source && (
        <FormSelect label="Status" name="status" defaultValue={source.status} hint="Retired sources can't be cited by new facts.">
          {SOURCE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {cap(s)}
            </option>
          ))}
        </FormSelect>
      )}
    </>
  );
}

export function PortalFields({ portal, sources }: { portal?: Portal | undefined; sources: Source[] }) {
  return (
    <>
      <Row>
        <FormText label="Name" name="name" defaultValue={portal?.name} />
        <FormSelect label="Type" name="type" defaultValue={portal?.type ?? 'direct'}>
          {PORTAL_TYPES.map((t) => (
            <option key={t} value={t}>
              {PORTAL_TYPE_LABELS[t]}
            </option>
          ))}
        </FormSelect>
      </Row>
      <FormText label="Link (https)" name="url" type="url" defaultValue={portal?.url} placeholder="https://" />
      <FormTextarea label="How to apply (optional)" name="instructions" defaultValue={portal?.instructions ?? ''} />
      <SourceSelect sources={sources} value={portal?.source.id} />
    </>
  );
}

export function UniversityFields({
  university,
  countries,
  portals,
}: {
  university?: University | undefined;
  countries: Country[];
  portals: Portal[];
}) {
  return (
    <>
      <Row>
        <FormText label="Name" name="name" defaultValue={university?.name} />
        <FormText label="City" name="city" defaultValue={university?.city} />
      </Row>
      <Row>
        <FormSelect label="Country" name="countryCode" defaultValue={university?.country.code ?? countries[0]?.code}>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </FormSelect>
        <FormSelect label="Usual application portal (optional)" name="defaultPortalId" defaultValue={university?.defaultPortal?.id ?? ''}>
          <option value="">None</option>
          {portals.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </FormSelect>
      </Row>
      <FormText label="Website (optional)" name="websiteUrl" type="url" defaultValue={university?.websiteUrl ?? ''} placeholder="https://" />
    </>
  );
}

export function ProgramFields({
  program,
  universities,
  portals,
  sources,
  universityId,
}: {
  program?: ProgramDetail | undefined;
  universities: University[];
  portals: Portal[];
  sources: Source[];
  universityId?: string | undefined;
}) {
  const tuition = program?.tuitionAmountMinor;
  return (
    <>
      <FormSelect label="University" name="universityId" defaultValue={program?.university.id ?? universityId ?? ''}>
        <option value="" disabled>
          Choose…
        </option>
        {universities.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} ({u.city}, {u.country.code})
          </option>
        ))}
      </FormSelect>
      <FormText label="Program name" name="name" defaultValue={program?.name} placeholder="MSc Computer Science" />
      <Row>
        <FormSelect label="Degree level" name="degreeLevel" defaultValue={program?.degreeLevel ?? 'master'}>
          {DEGREE_LEVELS.map((d) => (
            <option key={d} value={d}>
              {d === 'phd' ? 'PhD' : cap(d)}
            </option>
          ))}
        </FormSelect>
        <FormText label="Subject area" name="field" defaultValue={program?.field} placeholder="Computer Science" />
      </Row>
      <Row>
        <FormCheckboxes
          legend="Taught in"
          name="languagesOfInstruction"
          options={INSTRUCTION_LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_LABELS[l] }))}
          defaultValues={program?.languagesOfInstruction ?? ['en']}
        />
        <FormCheckboxes
          legend="Intakes"
          name="intakeSeasons"
          options={INTAKE_SEASONS.map((s) => ({ value: s, label: INTAKE_LABELS[s] }))}
          defaultValues={program?.intakeSeasons ?? []}
        />
      </Row>
      <Row>
        <FormText label="Duration (months, optional)" name="durationMonths" type="number" inputMode="numeric" defaultValue={program?.durationMonths ?? ''} />
        <FormText label="ECTS (optional)" name="ects" type="number" inputMode="numeric" defaultValue={program?.ects ?? ''} />
      </Row>
      <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
        <legend className="px-1 text-sm font-medium text-ink">Tuition, exactly as the source states it</legend>
        <Row>
          <FormText
            label="Amount (leave empty if not stated)"
            name="tuitionAmount"
            inputMode="decimal"
            defaultValue={tuition === null || tuition === undefined ? '' : String(tuition / 100)}
            hint="0 means no tuition. Major units, e.g. 1500.00"
          />
          <FormText label="Currency" name="tuitionCurrency" defaultValue={program?.tuitionCurrency ?? 'EUR'} maxLength={3} />
        </Row>
        <Row>
          <FormSelect label="Per" name="tuitionPeriod" defaultValue={program?.tuitionPeriod ?? ''}>
            <option value="">—</option>
            {TUITION_PERIODS.map((p) => (
              <option key={p} value={p}>
                {cap(p)}
              </option>
            ))}
          </FormSelect>
          <FormText label="Applies to (optional)" name="tuitionAppliesTo" defaultValue={program?.tuitionAppliesTo ?? ''} placeholder="non-EU students" />
        </Row>
      </fieldset>
      <Row>
        <FormSelect label="Application portal (optional)" name="portalId" defaultValue={program?.portal?.id ?? ''}>
          <option value="">University’s usual portal</option>
          {portals.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </FormSelect>
        <FormText label="Program page (https)" name="programUrl" type="url" defaultValue={program?.programUrl} placeholder="https://" />
      </Row>
      <SourceSelect sources={sources} value={program?.source.id} />
      {program && (
        <FormSelect label="Status" name="status" defaultValue={program.status} hint="Retired programs stay in the catalog for history.">
          {PROGRAM_STATUSES.map((s) => (
            <option key={s} value={s}>
              {PROGRAM_STATUS_TAGS[s].label}
            </option>
          ))}
        </FormSelect>
      )}
    </>
  );
}

export function RequirementFields({ requirement, sources }: { requirement?: Requirement | undefined; sources: Source[] }) {
  return (
    <>
      <FormSelect label="Kind" name="kind" defaultValue={requirement?.kind ?? 'subject_background'}>
        {REQUIREMENT_KINDS.map((k) => (
          <option key={k} value={k}>
            {REQUIREMENT_KIND_LABELS[k]}
          </option>
        ))}
      </FormSelect>
      <FormTextarea
        label="Requirement, as the source states it"
        name="description"
        defaultValue={requirement?.description}
        hint="Don't convert grades or paraphrase thresholds."
      />
      <FormCheckbox label="Mandatory" name="isMandatory" defaultChecked={requirement?.isMandatory ?? true} />
      <RuleFields rule={requirement?.rule ?? null} />
      <SourceSelect sources={sources} value={requirement?.source.id} />
    </>
  );
}

/** The check the matcher runs. Fill only the fields for the chosen type; no rule = shown as "uncertain". */
function RuleFields({ rule }: { rule: Requirement['rule'] }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <legend className="px-1 text-sm font-medium text-ink">Automatic check for matching (optional)</legend>
      <FormSelect
        label="Check type"
        name="ruleType"
        defaultValue={rule?.type ?? ''}
        hint="Write it from the source's own numbers. Grades are never converted, so other scales stay “uncertain”."
      >
        <option value="">None — show as uncertain</option>
        <option value="degree_level">Minimum degree level</option>
        <option value="subject">Accepted subjects</option>
        <option value="min_grade">Minimum grade</option>
        <option value="min_duration">Minimum degree length</option>
      </FormSelect>
      <Row>
        <FormSelect label="Degree level (degree level check)" name="ruleMinLevel" defaultValue={rule?.type === 'degree_level' ? rule.minLevel : 'bachelor'}>
          <option value="bachelor">Bachelor’s</option>
          <option value="master">Master’s</option>
        </FormSelect>
        <FormText
          label="Min years (length check)"
          name="ruleMinYears"
          inputMode="numeric"
          defaultValue={rule?.type === 'min_duration' ? rule.minYears : ''}
        />
      </Row>
      <FormText
        label="Accepted subjects, comma-separated (subject check)"
        name="ruleAcceptedFields"
        defaultValue={rule?.type === 'subject' ? rule.acceptedFields.join(', ') : ''}
        placeholder="Computer Science, Software Engineering"
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <FormSelect label="Grade scheme" name="ruleScheme" defaultValue={rule?.type === 'min_grade' ? rule.scheme : 'cgpa'}>
          <option value="cgpa">CGPA</option>
          <option value="percentage">Percentage</option>
        </FormSelect>
        <FormText label="Minimum" name="ruleMinValue" inputMode="decimal" defaultValue={rule?.type === 'min_grade' ? rule.minValue : ''} />
        <FormText label="Scale (CGPA)" name="ruleScale" inputMode="decimal" defaultValue={rule?.type === 'min_grade' ? (rule.scale ?? '') : ''} />
      </div>
    </fieldset>
  );
}

export function LanguageRequirementFields({ requirement, sources }: { requirement?: LanguageRequirement | undefined; sources: Source[] }) {
  return (
    <>
      <Row>
        <FormSelect label="Test" name="test" defaultValue={requirement?.test ?? 'ielts_academic'}>
          {ENGLISH_TESTS.map((t) => (
            <option key={t} value={t}>
              {TEST_LABELS[t]}
            </option>
          ))}
        </FormSelect>
        <FormText label="Minimum overall" name="minOverall" inputMode="decimal" defaultValue={requirement?.minOverall ?? ''} />
      </Row>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {SUBSCORE_KEYS.map((k) => (
          <FormText
            key={k}
            label={`Min ${k} (optional)`}
            name={`minSubscores.${k}`}
            inputMode="decimal"
            defaultValue={requirement?.minSubscores?.[k] ?? ''}
          />
        ))}
      </div>
      <FormTextarea label="Waiver conditions (optional)" name="waiverConditions" defaultValue={requirement?.waiverConditions ?? ''} />
      <SourceSelect sources={sources} value={requirement?.source.id} />
    </>
  );
}

export function DeadlineFields({ deadline, sources, countryCode }: { deadline?: Deadline | undefined; sources: Source[]; countryCode: string }) {
  return (
    <>
      <Row>
        <FormSelect label="Kind" name="kind" defaultValue={deadline?.kind ?? 'application'}>
          {DEADLINE_KINDS.map((k) => (
            <option key={k} value={k}>
              {DEADLINE_KIND_LABELS[k]}
            </option>
          ))}
        </FormSelect>
        <FormText label="Due on" name="dueOn" type="date" defaultValue={deadline?.dueOn} />
      </Row>
      <Row>
        <FormSelect label="Intake" name="intakeSeason" defaultValue={deadline?.intakeSeason ?? 'autumn'}>
          {INTAKE_SEASONS.map((s) => (
            <option key={s} value={s}>
              {INTAKE_LABELS[s]}
            </option>
          ))}
        </FormSelect>
        <FormText label="Intake year" name="intakeYear" type="number" inputMode="numeric" defaultValue={deadline?.intakeYear ?? ''} />
      </Row>
      <Row>
        <FormText label="Applies to (optional)" name="appliesTo" defaultValue={deadline?.appliesTo ?? ''} placeholder="non-EU applicants" />
        <FormText
          label="Time zone"
          name="timezone"
          defaultValue={deadline?.timezone ?? (countryCode === 'NL' ? 'Europe/Amsterdam' : 'Europe/Berlin')}
          hint="As stated by the source."
        />
      </Row>
      <SourceSelect sources={sources} value={deadline?.source.id} />
    </>
  );
}
