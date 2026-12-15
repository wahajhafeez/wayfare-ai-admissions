import type { EducationRecord, Profile, TestScore } from '@wayfare/shared';
import { profileSchema } from '@wayfare/shared';
import type {
  EducationRecordRow,
  ProfileRow,
  TestScoreRow,
} from '../../database/schema/index.js';

export const EMPTY_PROFILE: Profile = {
  nationality: 'PK',
  targetDegreeLevel: null,
  destinationCountries: [],
  targetIntakeYear: null,
  targetIntakeSeason: null,
};

export function toProfile(row: ProfileRow | undefined): Profile {
  if (!row) return EMPTY_PROFILE;
  // text[] and char(2) aren't enum-typed in SQL; parse so bad data can't leave the API silently.
  return profileSchema.parse({
    nationality: row.nationality,
    targetDegreeLevel: row.targetDegreeLevel,
    destinationCountries: row.destinationCountries,
    targetIntakeYear: row.targetIntakeYear,
    targetIntakeSeason: row.targetIntakeSeason,
  });
}

export function toEducationRecord(row: EducationRecordRow): EducationRecord {
  return {
    id: row.id,
    level: row.level,
    status: row.status,
    institution: row.institution,
    awardingBody: row.awardingBody,
    fieldOfStudy: row.fieldOfStudy,
    durationYears: row.durationYears,
    gradingScheme: row.gradingScheme,
    gradeValue: row.gradeValue,
    gradeScale: row.gradeScale,
    division: row.division,
    subjects: row.subjects,
    completionYear: row.completionYear,
    completionMonth: row.completionMonth,
  };
}

export function toTestScore(row: TestScoreRow): TestScore {
  return {
    id: row.id,
    test: row.test,
    status: row.status,
    overall: row.overall,
    subscores: row.subscores,
    testDate: row.testDate,
  };
}
