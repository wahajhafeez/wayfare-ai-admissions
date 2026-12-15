import { SUBSCORE_KEYS, type EducationRecordInput, type ProfilePlansInput, type TestScoreInput } from '@wayfare/shared';

const str = (fd: FormData, key: string): string | undefined => {
  const v = fd.get(key);
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
};

/** Empty → undefined (so "required" messages apply); unparseable → NaN (so "Enter a number" applies). */
const num = (fd: FormData, key: string): number | undefined => {
  const v = str(fd, key);
  return v === undefined ? undefined : Number(v);
};

// Form values are untrusted strings: these helpers only shape them. The shared zod schemas validate.
export function plansFromForm(fd: FormData): Partial<Record<keyof ProfilePlansInput, unknown>> {
  return {
    targetDegreeLevel: str(fd, 'targetDegreeLevel'),
    destinationCountries: fd.getAll('destinationCountries').filter((v) => typeof v === 'string'),
    targetIntakeYear: num(fd, 'targetIntakeYear'),
    targetIntakeSeason: str(fd, 'targetIntakeSeason'),
  };
}

export function educationRecordFromForm(fd: FormData): Partial<Record<keyof EducationRecordInput, unknown>> {
  const names = fd.getAll('subjectName');
  const grades = fd.getAll('subjectGrade');
  const subjects = names.flatMap((name, i) => {
    if (typeof name !== 'string' || name.trim() === '') return [];
    const grade = grades[i];
    return [{ name: name.trim(), ...(typeof grade === 'string' && grade.trim() ? { grade: grade.trim() } : {}) }];
  });

  return {
    level: str(fd, 'level'),
    status: str(fd, 'status'),
    institution: str(fd, 'institution') ?? '',
    awardingBody: str(fd, 'awardingBody') ?? '',
    fieldOfStudy: str(fd, 'fieldOfStudy'),
    durationYears: num(fd, 'durationYears'),
    gradingScheme: str(fd, 'gradingScheme'),
    gradeValue: num(fd, 'gradeValue'),
    gradeScale: num(fd, 'gradeScale'),
    division: str(fd, 'division'),
    subjects,
    completionYear: num(fd, 'completionYear'),
    completionMonth: num(fd, 'completionMonth'),
  };
}

export function testScoreFromForm(fd: FormData): Partial<Record<keyof TestScoreInput, unknown>> {
  const subscores = Object.fromEntries(
    SUBSCORE_KEYS.flatMap((k) => {
      const v = num(fd, `subscores.${k}`);
      return v === undefined ? [] : [[k, v]];
    }),
  );
  return {
    test: str(fd, 'test'),
    status: str(fd, 'status'),
    overall: num(fd, 'overall'),
    subscores: Object.keys(subscores).length ? subscores : undefined,
    testDate: str(fd, 'testDate'),
  };
}
