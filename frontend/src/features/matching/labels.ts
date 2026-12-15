import type { MatchBucket, MatchVerdict } from '@wayfare/shared';

export const BUCKET_LABELS: Record<MatchBucket, { title: string; hint: string; tone: 'ok' | 'progress' | 'attention' }> = {
  highly_compatible: { title: 'You meet every checked requirement', hint: 'Still check each source before applying.', tone: 'ok' },
  potentially_compatible: { title: 'Some requirements need checking', hint: 'Nothing rules you out, but some checks are uncertain.', tone: 'progress' },
  not_yet_compatible: { title: 'Not yet', hint: 'At least one requirement isn’t met yet — see what to work on.', tone: 'attention' },
};

export const VERDICT_TAGS: Record<MatchVerdict, { tone: 'ok' | 'progress' | 'attention'; label: string }> = {
  meets: { tone: 'ok', label: 'Meets' },
  does_not_meet: { tone: 'attention', label: 'Doesn’t meet yet' },
  uncertain: { tone: 'progress', label: 'Uncertain' },
};
