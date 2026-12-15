import { describe, expect, it } from 'vitest';
import { matchVerdictSchema, requiresReview } from './index.js';

describe('shared contracts', () => {
  it('rejects probability-style verdicts', () => {
    expect(matchVerdictSchema.safeParse('85%').success).toBe(false);
    expect(matchVerdictSchema.safeParse('likely').success).toBe(false);
    expect(matchVerdictSchema.parse('uncertain')).toBe('uncertain');
  });

  it('flags low confidence for review', () => {
    expect(requiresReview('low')).toBe(true);
    expect(requiresReview('high')).toBe(false);
  });
});
