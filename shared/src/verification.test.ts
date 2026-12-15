import { describe, expect, it } from 'vitest';
import { CONFLICT_MESSAGE, resolveConflictInputSchema } from './verification.js';

describe('verification contracts', () => {
  it('uses the exact product wording for conflicts (PDF §13)', () => {
    expect(CONFLICT_MESSAGE).toBe('Conflicting information found — flagged for verification');
  });

  it('never resolves a conflict silently', () => {
    expect(resolveConflictInputSchema.safeParse({ resolutionNote: '   ' }).success).toBe(false);
    expect(resolveConflictInputSchema.safeParse({ resolutionNote: 'Checked the university page.' }).success).toBe(true);
  });
});
