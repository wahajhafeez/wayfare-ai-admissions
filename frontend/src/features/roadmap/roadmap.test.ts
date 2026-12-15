import { attestationRuleInputSchema, attestationStepInputSchema, formatMoney } from '@wayfare/shared';
import { describe, expect, it } from 'vitest';
import { validateForApi } from '@/lib/forms/form-state';
import { attestationRuleFromForm, attestationStepFromForm } from './form-data';

const fd = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};
const uuid = '01a21400-0000-7000-8000-000000000001';
const other = '01a21400-0000-7000-8000-000000000002';

describe('admin attestation forms', () => {
  it('splits documents by line and keeps blank optional fields as null', () => {
    const input = attestationStepFromForm(
      fd([
        ['authority', 'hec'],
        ['title', 'Degree attestation'],
        ['why', 'Embassies ask for HEC-attested degrees.'],
        ['requiredDocuments', 'Original degree\n\n Transcript \n'],
        ['officialUrl', ''],
        ['processingDaysMin', ''],
        ['processingDaysMax', '20'],
        ['sourceId', uuid],
      ]),
    );
    expect(input.requiredDocuments).toEqual(['Original degree', 'Transcript']);
    expect(input.officialUrl).toBeNull();
    expect(input.processingDaysMin).toBeNull();
    expect(validateForApi(attestationStepInputSchema, input).ok).toBe(true);
  });

  it('rejects a max below the min on the max field', () => {
    const r = validateForApi(
      attestationStepInputSchema,
      attestationStepFromForm(
        fd([
          ['authority', 'ibcc'],
          ['title', 'Equivalence'],
          ['why', 'Needed for O/A levels.'],
          ['processingDaysMin', '10'],
          ['processingDaysMax', '5'],
          ['sourceId', uuid],
        ]),
      ),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fieldErrors.processingDaysMax).toBeDefined();
  });

  it('leaves out empty condition groups so they mean "anyone"', () => {
    const input = attestationRuleFromForm(
      fd([
        ['stepId', uuid],
        ['sequence', '20'],
        ['educationLevels', 'a_level'],
        ['awardingBodyIncludes', 'Cambridge, Edexcel'],
        ['dependsOnStepIds', other],
        ['activeFrom', ''],
      ]),
    );
    expect(input.conditions).toEqual({ educationLevels: ['a_level'], awardingBodyIncludes: ['Cambridge', 'Edexcel'] });
    expect(JSON.parse(JSON.stringify(input.conditions))).not.toHaveProperty('portalTypes');
    expect(validateForApi(attestationRuleInputSchema, input).ok).toBe(true);
  });
});

describe('assessment price', () => {
  it('formats integer minor units without decimals', () => {
    expect(formatMoney({ amountMinor: 500000, currency: 'PKR' })).toMatch(/5,000/);
  });
});
