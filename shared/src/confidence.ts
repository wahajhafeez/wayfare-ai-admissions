import { z } from 'zod';

/**
 * Confidence attached to AI extractions and Source records.
 * `low` must always surface to the user/admin as "needs review", never as fact.
 */
export const CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;

export const confidenceSchema = z.enum(CONFIDENCE_LEVELS);
export type Confidence = z.infer<typeof confidenceSchema>;

export const requiresReview = (c: Confidence): boolean => c === 'low';
