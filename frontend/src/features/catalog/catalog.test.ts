import {
  conflictInputSchema,
  languageRequirementInputSchema,
  programInputSchema,
  sourceInputSchema,
  verifySourceInputSchema,
} from '@wayfare/shared';
import { describe, expect, it } from 'vitest';
import { validateForApi } from '@/lib/forms/form-state';
import { conflictFromForm, languageRequirementFromForm, programFromForm, sourceFromForm, verifyFromForm } from './form-data';
import { formatTuition } from './labels';

const fd = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};
const uuid = '01a21400-0000-7000-8000-000000000001';

describe('admin catalog forms', () => {
  const program = (extra: [string, string][] = []) =>
    programFromForm(
      fd([
        ['universityId', uuid],
        ['name', 'MSc Example'],
        ['degreeLevel', 'master'],
        ['field', 'Computer Science'],
        ['languagesOfInstruction', 'en'],
        ['languagesOfInstruction', 'de'],
        ['intakeSeasons', 'autumn'],
        ['programUrl', 'https://example.de/msc'],
        ['sourceId', uuid],
        ['tuitionCurrency', 'EUR'],
        ...extra,
      ]),
    );

  it('turns typed tuition into integer cents and an empty amount into "not stated"', () => {
    expect(program([['tuitionAmount', '1,500.50'], ['tuitionPeriod', 'semester']]).tuitionAmountMinor).toBe(150050);
    expect(program([['tuitionAmount', '0']]).tuitionAmountMinor).toBe(0);
    expect(program().tuitionAmountMinor).toBeNull();
  });

  it('sends a body the API accepts as-is', () => {
    const checked = validateForApi(programInputSchema, program([['tuitionAmount', '1500'], ['tuitionPeriod', 'semester']]));
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(programInputSchema.safeParse(checked.body).success).toBe(true);
      expect(checked.body.languagesOfInstruction).toEqual(['en', 'de']);
    }
  });

  it('keeps only the section minimums that were filled in', () => {
    const input = languageRequirementFromForm(
      fd([['test', 'ielts_academic'], ['minOverall', '6.5'], ['minSubscores.writing', '6'], ['minSubscores.reading', ''], ['sourceId', uuid]]),
    );
    expect(input.minSubscores).toEqual({ writing: 6 });
    expect(languageRequirementInputSchema.safeParse(input).success).toBe(true);
  });

  it('maps source errors to the right fields', () => {
    const checked = validateForApi(
      sourceInputSchema,
      sourceFromForm(fd([['url', 'http://x.de'], ['lastVerifiedOn', '2026-11-01'], ['nextVerificationDue', '2026-10-01']])),
    );
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(Object.keys(checked.fieldErrors)).toEqual(expect.arrayContaining(['url', 'publisher', 'title']));
  });

  it('shows tuition exactly as stated, never as a guess', () => {
    expect(formatTuition({ tuitionAmountMinor: null, tuitionCurrency: null, tuitionPeriod: null })).toBe('Not stated by the source');
    expect(formatTuition({ tuitionAmountMinor: 0, tuitionCurrency: 'EUR', tuitionPeriod: null })).toBe('No tuition');
    expect(formatTuition({ tuitionAmountMinor: 1_500_00, tuitionCurrency: 'EUR', tuitionPeriod: 'semester' })).toBe('€1,500.00 / semester');
  });
});

describe('verification forms', () => {
  const other = '01a21400-0000-7000-8000-000000000002';

  it('needs two different sources and both values to flag a conflict', () => {
    const form = (b: string) =>
      conflictFromForm(
        fd([
          ['entityType', 'deadline'],
          ['entityId', uuid],
          ['sourceAId', uuid],
          ['field', 'Application deadline'],
          ['valueA', '2027-01-15'],
          ['valueB', '2027-04-01'],
          ['sourceBId', b],
        ]),
      );
    expect(validateForApi(conflictInputSchema, form(other)).ok).toBe(true);
    const same = validateForApi(conflictInputSchema, form(uuid));
    expect(same.ok).toBe(false);
    if (!same.ok) expect(same.fieldErrors.sourceBId).toMatch(/two different sources/);
  });

  it('only accepts a future re-verification date', () => {
    expect(validateForApi(verifySourceInputSchema, verifyFromForm(fd([['nextVerificationDue', '2020-01-01']]))).ok).toBe(false);
    expect(validateForApi(verifySourceInputSchema, verifyFromForm(fd([['nextVerificationDue', '2099-01-01']]))).ok).toBe(true);
  });
});

describe('requirement rule form', () => {
  it('builds only the chosen check, which the API accepts', async () => {
    const { requirementFromForm } = await import('./form-data');
    const { requirementInputSchema } = await import('@wayfare/shared');
    const base: [string, string][] = [['kind', 'min_grade'], ['description', 'CGPA 3.0/4'], ['isMandatory', 'on'], ['sourceId', uuid]];
    const grade = requirementFromForm(fd([...base, ['ruleType', 'min_grade'], ['ruleScheme', 'cgpa'], ['ruleMinValue', '3'], ['ruleScale', '4'], ['ruleMinYears', '4']]));
    expect(grade.rule).toEqual({ type: 'min_grade', scheme: 'cgpa', minValue: 3, scale: 4 });
    expect(requirementInputSchema.safeParse(grade).success).toBe(true);
    const subject = requirementFromForm(fd([...base, ['ruleType', 'subject'], ['ruleAcceptedFields', 'Computer Science, Informatics,']]));
    expect(subject.rule).toEqual({ type: 'subject', acceptedFields: ['Computer Science', 'Informatics'] });
    expect(requirementFromForm(fd(base)).rule).toBeNull();
  });
});
