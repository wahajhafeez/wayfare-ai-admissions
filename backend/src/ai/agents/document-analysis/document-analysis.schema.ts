import { ANALYZABLE_DOCUMENT_TYPES, CONFIDENCE_LEVELS } from '@wayfare/shared';
import { z } from 'zod';

/**
 * What the model must return. Deliberately loose (keys are plain strings, values are text):
 * the deterministic validation step decides what is accepted, not the model.
 */
export const modelOutputSchema = z.object({
  documentType: z
    .enum([...ANALYZABLE_DOCUMENT_TYPES, 'other'])
    .describe('What this document actually is, judged from its content only'),
  readable: z
    .boolean()
    .describe(
      'false if the document is too blurry, cut off, or not a document at all',
    ),
  fields: z.array(
    z.object({
      key: z
        .string()
        .describe('One of the requested field keys, exactly as given'),
      value: z
        .string()
        .nullable()
        .describe(
          'Exactly as printed on the document; null if it is not on the document',
        ),
      confidence: z.enum(CONFIDENCE_LEVELS),
      evidence: z
        .string()
        .nullable()
        .describe(
          'Where it was read, e.g. "page 1, results table" (max 120 characters)',
        ),
    }),
  ),
});
export type ModelOutput = z.output<typeof modelOutputSchema>;
