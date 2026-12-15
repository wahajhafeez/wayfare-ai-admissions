import type { Profile } from '@wayfare/shared';
import { computeCompleteness } from './completeness.js';

const emptyProfile: Profile = {
  nationality: 'PK',
  targetDegreeLevel: null,
  destinationCountries: [],
  targetIntakeYear: null,
  targetIntakeSeason: null,
};
const masterPlans: Profile = {
  ...emptyProfile,
  targetDegreeLevel: 'master',
  destinationCountries: ['DE'],
  targetIntakeYear: 2027,
  targetIntakeSeason: 'autumn',
};
const rec = (
  id: string,
  level: 'matric' | 'hssc' | 'bachelor' | 'o_level' | 'a_level',
) => ({ id, level });

describe('computeCompleteness', () => {
  it('starts at 0% with nothing filled in', () => {
    const c = computeCompleteness(emptyProfile, [], []);
    expect(c.percent).toBe(0);
    expect(c.items.map((i) => i.key)).toEqual([
      'plans',
      'secondary_education',
      'higher_secondary_education',
      'english_test',
      'passport_document',
    ]);
  });

  it('adds a bachelor prerequisite for master applicants', () => {
    const c = computeCompleteness(
      masterPlans,
      [rec('a', 'matric'), rec('b', 'hssc')],
      [],
    );
    expect(c.items.find((i) => i.key === 'prerequisite_degree')).toEqual({
      key: 'prerequisite_degree',
      done: false,
    });
    // plans, secondary, higher secondary done; prerequisite, english, academic docs, passport not
    expect(c.percent).toBe(43);
  });

  it('needs a linked transcript or certificate for every qualification', () => {
    const records = [rec('a', 'matric'), rec('b', 'hssc')];
    const one = computeCompleteness(
      masterPlans,
      records,
      [],
      [{ type: 'transcript', educationRecordId: 'a', testScoreId: null }],
    );
    const both = computeCompleteness(
      masterPlans,
      records,
      [],
      [
        { type: 'transcript', educationRecordId: 'a', testScoreId: null },
        {
          type: 'degree_certificate',
          educationRecordId: 'b',
          testScoreId: null,
        },
      ],
    );
    expect(one.items.find((i) => i.key === 'academic_documents')?.done).toBe(
      false,
    );
    expect(both.items.find((i) => i.key === 'academic_documents')?.done).toBe(
      true,
    );
  });

  it('asks for a test report only once a test is taken', () => {
    const booked = computeCompleteness(masterPlans, [], [{ status: 'booked' }]);
    const taken = computeCompleteness(masterPlans, [], [{ status: 'taken' }]);
    expect(booked.items.some((i) => i.key === 'english_test_report')).toBe(
      false,
    );
    expect(taken.items.find((i) => i.key === 'english_test_report')?.done).toBe(
      false,
    );
  });

  it('reaches 100% for a complete bachelor applicant with documents', () => {
    const c = computeCompleteness(
      { ...masterPlans, targetDegreeLevel: 'bachelor' },
      [rec('o', 'o_level'), rec('a', 'a_level')],
      [{ status: 'taken' }],
      [
        { type: 'transcript', educationRecordId: 'o', testScoreId: null },
        { type: 'transcript', educationRecordId: 'a', testScoreId: null },
        {
          type: 'english_test_report',
          educationRecordId: null,
          testScoreId: null,
        },
        { type: 'passport', educationRecordId: null, testScoreId: null },
      ],
    );
    expect(c.percent).toBe(100);
  });

  it('counts a booked English test but not a planned one', () => {
    const planned = computeCompleteness(
      masterPlans,
      [],
      [{ status: 'planned' }],
    );
    const booked = computeCompleteness(masterPlans, [], [{ status: 'booked' }]);
    expect(planned.items.find((i) => i.key === 'english_test')?.done).toBe(
      false,
    );
    expect(booked.items.find((i) => i.key === 'english_test')?.done).toBe(true);
  });

  it('returns only checklist data — never a score-like field', () => {
    const c = computeCompleteness(masterPlans, [], []);
    expect(Object.keys(c).sort()).toEqual(['items', 'percent']);
  });
});
