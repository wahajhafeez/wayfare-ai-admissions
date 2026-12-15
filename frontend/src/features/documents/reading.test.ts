import { EXTRACTION_FIELD_KEYS } from '@wayfare/shared';
import { describe, expect, it } from 'vitest';
import { CONFIDENCE_TAGS, EXTRACTION_FIELD_LABELS, readingLinkLabel } from './labels';

describe('AI reading labels', () => {
  it('offers reading only for documents the agent can read', () => {
    expect(readingLinkLabel({ type: 'transcript', status: 'uploaded' })).toBe('Read with AI');
    expect(readingLinkLabel({ type: 'passport', status: 'needs_review' })).toBe('Review reading');
    expect(readingLinkLabel({ type: 'english_test_report', status: 'extracted' })).toBe('View reading');
    expect(readingLinkLabel({ type: 'transcript', status: 'processing' })).toBe('Being read…');
    expect(readingLinkLabel({ type: 'cv', status: 'uploaded' })).toBeNull();
    expect(readingLinkLabel({ type: 'transcript', status: 'rejected' })).toBeNull();
  });

  it('labels every extractable field', () => {
    for (const key of EXTRACTION_FIELD_KEYS) expect(EXTRACTION_FIELD_LABELS[key as keyof typeof EXTRACTION_FIELD_LABELS]).toBeTruthy();
  });

  it('always asks the student to confirm low confidence, never shows a percentage', () => {
    expect(CONFIDENCE_TAGS.low).toEqual({ tone: 'attention', label: 'Low · please confirm' });
    for (const tag of Object.values(CONFIDENCE_TAGS)) expect(tag.label).not.toMatch(/%|chance/);
  });
});
