import { z } from 'zod';
import { confidenceSchema } from './confidence.js';
import { documentSchema, type DocumentType } from './documents.js';

/**
 * Document Analysis (T4). The agent reads an uploaded document and proposes field values, each with
 * its own confidence. Nothing it extracts is treated as fact until the student confirms low-confidence
 * fields (product rule #4). Values are kept as the document states them — no conversion (ADR-008).
 */

/** Document types the analysis agent can read. Others (CV, letters) are stored but not analysed. */
export const ANALYZABLE_DOCUMENT_TYPES = [
  'transcript',
  'degree_certificate',
  'provisional_certificate',
  'english_test_report',
  'passport',
] as const satisfies readonly DocumentType[];
export type AnalyzableDocumentType = (typeof ANALYZABLE_DOCUMENT_TYPES)[number];

export const isAnalyzable = (type: DocumentType): type is AnalyzableDocumentType =>
  (ANALYZABLE_DOCUMENT_TYPES as readonly string[]).includes(type);

const ACADEMIC_FIELDS = [
  'student_name',
  'institution',
  'awarding_body',
  'qualification_title',
  'grading_scheme',
  'grade_value',
  'grade_scale',
  'division',
  'completion_date',
] as const;
const ENGLISH_TEST_FIELDS = [
  'candidate_name',
  'test_name',
  'test_date',
  'overall',
  'listening',
  'reading',
  'writing',
  'speaking',
] as const;
/** Only what the product needs. Passport and ID numbers are never extracted. */
const PASSPORT_FIELDS = ['full_name', 'nationality', 'expiry_date'] as const;

/** Which fields the agent extracts for each document type. */
export const EXTRACTION_FIELDS = {
  transcript: ACADEMIC_FIELDS,
  degree_certificate: ACADEMIC_FIELDS,
  provisional_certificate: ACADEMIC_FIELDS,
  english_test_report: ENGLISH_TEST_FIELDS,
  passport: PASSPORT_FIELDS,
} as const satisfies Record<AnalyzableDocumentType, readonly string[]>;

export const EXTRACTION_FIELD_KEYS = [
  ...new Set([...ACADEMIC_FIELDS, ...ENGLISH_TEST_FIELDS, ...PASSPORT_FIELDS]),
] as [string, ...string[]];
export const extractionFieldKeySchema = z.enum(EXTRACTION_FIELD_KEYS);
export type ExtractionFieldKey = z.infer<typeof extractionFieldKeySchema>;

/** One extracted value. `value: null` = not found on the document (never guessed). */
export const extractedFieldSchema = z.object({
  key: extractionFieldKeySchema,
  value: z.string().nullable(),
  confidence: confidenceSchema,
  /** Where on the document it was read (short, e.g. "page 1, CGPA line"), or why it was flagged. */
  evidence: z.string().max(300).nullable(),
  /** True once the student confirmed or corrected it. */
  confirmedByStudent: z.boolean(),
});
export type ExtractedField = z.infer<typeof extractedFieldSchema>;

export const extractionSchema = z.object({
  id: z.uuid(),
  documentId: z.uuid(),
  /** What the agent thinks the document is; differs from the uploaded type → flagged. */
  detectedType: z.enum([...ANALYZABLE_DOCUMENT_TYPES, 'other']),
  typeMatches: z.boolean(),
  fields: z.array(extractedFieldSchema),
  overallConfidence: confidenceSchema,
  needsReview: z.boolean(),
  model: z.string(),
  promptVersion: z.string(),
  reviewedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type ExtractionDto = z.infer<typeof extractionSchema>;

/** The student must explicitly agree before a document is sent to the AI reader (CLAUDE.md §12). */
export const analyzeDocumentRequestSchema = z.object({
  consent: z.literal(true, { error: 'Please agree to let Wayfare read this document' }),
});
export type AnalyzeDocumentRequest = z.infer<typeof analyzeDocumentRequestSchema>;
export const analyzeDocumentResponseSchema = z.object({ document: documentSchema });

/** Student confirms (value unchanged) or corrects (new value) fields the agent proposed. */
export const reviewExtractionRequestSchema = z.object({
  fields: z
    .array(
      z.object({
        key: extractionFieldKeySchema,
        value: z.string().trim().max(200).nullable(),
      }),
    )
    .min(1)
    .max(20)
    .refine((list) => new Set(list.map((f) => f.key)).size === list.length, {
      message: 'Each field can appear once',
    }),
});
export type ReviewExtractionRequest = z.infer<typeof reviewExtractionRequestSchema>;

/** Max analyses a student can start per 24 hours (protects the LLM quota and cost). */
export const MAX_ANALYSES_PER_DAY = 20;
