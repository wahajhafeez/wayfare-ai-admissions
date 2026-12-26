import { describe, expect, it } from 'vitest';
import {
  isSourceStale,
  languageRequirementInputSchema,
  programInputSchema,
  sourceInputSchema,
} from './catalog.js';

const uuid = '01a21400-0000-7000-8000-000000000001';

describe('catalog contracts', () => {
  it('treats a source past its due date, or flagged by re-verification, as stale', () => {
    const now = new Date('2026-11-25T12:00:00Z');
    expect(isSourceStale({ nextVerificationDue: '2026-12-01T00:00:00Z', status: 'active' }, now)).toBe(false);
    expect(isSourceStale({ nextVerificationDue: '2026-11-01T00:00:00Z', status: 'active' }, now)).toBe(true);
    expect(isSourceStale({ nextVerificationDue: '2026-12-01T00:00:00Z', status: 'change_detected' }, now)).toBe(true);
  });

  it('accepts only https sources re-verified after they were checked', () => {
    const base = {
      url: 'https://www.daad.de/en/',
      type: 'official_government',
      publisher: 'DAAD',
      title: 'Study in Germany',
      confidence: 'high',
      lastVerifiedOn: '2026-11-01',
      nextVerificationDue: '2026-12-01',
    };
    expect(sourceInputSchema.safeParse(base).success).toBe(true);
    expect(sourceInputSchema.safeParse({ ...base, url: 'http://www.daad.de' }).success).toBe(false);
    expect(sourceInputSchema.safeParse({ ...base, nextVerificationDue: '2026-11-01' }).success).toBe(false);
  });

  it('needs currency and period whenever tuition is charged, and never converts it', () => {
    const program = {
      universityId: uuid,
      name: 'MSc Example',
      degreeLevel: 'master',
      field: 'Computer Science',
      languagesOfInstruction: ['en'],
      intakeSeasons: ['autumn'],
      programUrl: 'https://example.nl/msc',
      sourceId: uuid,
    };
    expect(programInputSchema.safeParse({ ...program, tuitionAmountMinor: 0 }).success).toBe(true);
    expect(programInputSchema.safeParse({ ...program, tuitionAmountMinor: 1_850_000 }).success).toBe(false);
    const ok = programInputSchema.parse({
      ...program,
      tuitionAmountMinor: 1_850_000,
      tuitionCurrency: 'EUR',
      tuitionPeriod: 'year',
    });
    expect(ok.tuitionAmountMinor).toBe(1_850_000);
  });

  it('checks language minimums against the test’s own band', () => {
    const ok = { test: 'toefl_ibt', minOverall: 90, minSubscores: { writing: 22 }, sourceId: uuid };
    expect(languageRequirementInputSchema.safeParse(ok).success).toBe(true);
    expect(languageRequirementInputSchema.safeParse({ ...ok, minOverall: 121 }).success).toBe(false);
    // TOEFL iBT requirements on the 1–6 scale (tests from 21 Jan 2026) are stated as the page states them.
    expect(languageRequirementInputSchema.safeParse({ ...ok, minOverall: 4.5, minSubscores: { writing: 4 } }).success).toBe(true);
    expect(languageRequirementInputSchema.safeParse({ ...ok, minOverall: 4.5, minSubscores: { writing: 22 } }).success).toBe(false);
    expect(
      languageRequirementInputSchema.safeParse({ test: 'duolingo', minOverall: 120, minSubscores: { reading: 100 }, sourceId: uuid }).success,
    ).toBe(false);
  });
});
