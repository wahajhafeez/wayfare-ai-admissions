import {
  ATTESTATION_AUTHORITIES,
  CATALOG_COUNTRIES,
  DEGREE_LEVELS,
  EDUCATION_LEVELS,
  PORTAL_TYPES,
  type AttestationRule,
  type AttestationStep,
  type Source,
} from '@wayfare/shared';
import { SourceSelect } from '@/features/catalog/components/catalog-fields';
import { FormCheckboxes, FormSelect, FormText, FormTextarea } from '@/features/catalog/components/fields';
import { PORTAL_TYPE_LABELS } from '@/features/catalog/labels';
import { DEGREE_LEVEL_LABELS, EDUCATION_LEVEL_LABELS } from '@/features/profile/labels';
import { AUTHORITY_LABELS } from '../labels';

// Admin field groups for attestation steps and the rules that trigger them (product rule #3).

const Row = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
const COUNTRY_LABELS = { DE: 'Germany', NL: 'Netherlands' } as const;

export function AttestationStepFields({ step, sources }: { step?: AttestationStep | undefined; sources: Source[] }) {
  return (
    <>
      <Row>
        <FormSelect label="Authority" name="authority" defaultValue={step?.authority ?? 'hec'}>
          {ATTESTATION_AUTHORITIES.map((a) => (
            <option key={a} value={a}>
              {AUTHORITY_LABELS[a]}
            </option>
          ))}
        </FormSelect>
        <FormText label="Title" name="title" defaultValue={step?.title} placeholder="Degree attestation by HEC" />
      </Row>
      <FormTextarea label="Why this step is needed" name="why" defaultValue={step?.why} hint="Plain language, from the source." />
      <FormTextarea
        label="Documents to bring, one per line"
        name="requiredDocuments"
        defaultValue={step?.requiredDocuments.join('\n')}
        rows={4}
      />
      <FormText label="Official page (https)" name="officialUrl" type="url" defaultValue={step?.officialUrl ?? ''} />
      <Row>
        <FormText
          label="Processing days — min (estimate)"
          name="processingDaysMin"
          inputMode="numeric"
          defaultValue={step?.processingDaysMin ?? ''}
        />
        <FormText
          label="Processing days — max (estimate)"
          name="processingDaysMax"
          inputMode="numeric"
          defaultValue={step?.processingDaysMax ?? ''}
        />
      </Row>
      <FormText
        label="Fee note, as the source states it"
        name="feeNote"
        defaultValue={step?.feeNote ?? ''}
        hint="Shown with “verify the current fee”. Don't type a fee you haven't seen on the source."
      />
      <SourceSelect sources={sources} value={step?.source.id} />
    </>
  );
}

export function AttestationRuleFields({ rule, steps }: { rule?: AttestationRule | undefined; steps: AttestationStep[] }) {
  const c = rule?.conditions ?? {};
  const stepOptions = steps.map((s) => ({ value: s.id, label: `${AUTHORITY_LABELS[s.authority]}: ${s.title}` }));
  return (
    <>
      <Row>
        <FormSelect label="Step" name="stepId" defaultValue={rule?.stepId ?? ''}>
          <option value="" disabled>
            Choose…
          </option>
          {stepOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </FormSelect>
        <FormText label="Order in checklist" name="sequence" inputMode="numeric" defaultValue={rule?.sequence ?? 10} hint="Lower comes first." />
      </Row>
      <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
        <legend className="px-1 text-sm font-medium text-ink">Applies when (empty group = anyone)</legend>
        <FormCheckboxes
          legend="Student has a qualification at"
          name="educationLevels"
          options={EDUCATION_LEVELS.map((l) => ({ value: l, label: EDUCATION_LEVEL_LABELS[l] }))}
          defaultValues={c.educationLevels ?? []}
        />
        <FormText
          label="Awarding body contains (comma-separated)"
          name="awardingBodyIncludes"
          defaultValue={c.awardingBodyIncludes?.join(', ') ?? ''}
          placeholder="Cambridge, Edexcel"
        />
        <FormCheckboxes
          legend="Target degree"
          name="targetDegreeLevels"
          options={DEGREE_LEVELS.map((d) => ({ value: d, label: DEGREE_LEVEL_LABELS[d] }))}
          defaultValues={c.targetDegreeLevels ?? []}
        />
        <FormCheckboxes
          legend="Destination"
          name="destinationCountries"
          options={CATALOG_COUNTRIES.map((k) => ({ value: k, label: COUNTRY_LABELS[k] }))}
          defaultValues={c.destinationCountries ?? []}
        />
        <FormCheckboxes
          legend="A shortlisted program applies through"
          name="portalTypes"
          options={PORTAL_TYPES.map((p) => ({ value: p, label: PORTAL_TYPE_LABELS[p] }))}
          defaultValues={c.portalTypes ?? []}
        />
      </fieldset>
      <FormCheckboxes
        legend="Must come after"
        name="dependsOnStepIds"
        options={stepOptions.filter((o) => o.value !== rule?.stepId)}
        defaultValues={rule?.dependsOnStepIds ?? []}
      />
      <Row>
        <FormText label="Active from" name="activeFrom" type="date" defaultValue={rule?.activeFrom ?? ''} />
        <FormText
          label="Active to (retire)"
          name="activeTo"
          type="date"
          defaultValue={rule?.activeTo ?? ''}
          hint="When a process changes, retire this rule and add a new one."
        />
      </Row>
    </>
  );
}
