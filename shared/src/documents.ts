import { z } from 'zod';

export const DOCUMENT_TYPES = [
  'transcript', // marks sheet / transcript for any qualification
  'degree_certificate', // certificate or degree for any qualification
  'provisional_certificate',
  'english_test_report', // IELTS TRF, TOEFL score report, …
  'passport',
  'cv',
  'recommendation_letter',
  'other',
] as const;

/** pending_upload → uploaded | rejected. processing → extracted | needs_review | failed arrive with T4. */
export const DOCUMENT_STATUSES = [
  'pending_upload',
  'uploaded',
  'rejected',
  'processing',
  'extracted',
  'needs_review',
  'failed',
] as const;

export const documentTypeSchema = z.enum(DOCUMENT_TYPES);
export const documentStatusSchema = z.enum(DOCUMENT_STATUSES);
export type DocumentType = z.infer<typeof documentTypeSchema>;
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

/** Types that belong to one qualification, and the one that belongs to an English test. */
export const EDUCATION_DOCUMENT_TYPES = ['transcript', 'degree_certificate', 'provisional_certificate'] as const;
export const TEST_DOCUMENT_TYPES = ['english_test_report'] as const;

export const ALLOWED_UPLOAD_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type AllowedUploadType = (typeof ALLOWED_UPLOAD_TYPES)[number];
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENTS = 30;

export const createUploadRequestSchema = z
  .object({
    type: documentTypeSchema,
    educationRecordId: z.uuid().optional(),
    testScoreId: z.uuid().optional(),
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(255)
      // Keep a display name only: strip any path the browser or a client sends.
      .transform((n) => n.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, '') || 'document'),
    contentType: z.enum(ALLOWED_UPLOAD_TYPES, { error: 'Upload a PDF, JPG or PNG file' }),
    sizeBytes: z
      .number()
      .int()
      .positive({ message: 'The file is empty' })
      .max(MAX_UPLOAD_BYTES, { message: 'Files can be up to 10 MB' }),
  })
  .superRefine((r, ctx) => {
    const isEducationDoc = (EDUCATION_DOCUMENT_TYPES as readonly string[]).includes(r.type);
    const isTestDoc = (TEST_DOCUMENT_TYPES as readonly string[]).includes(r.type);
    if (r.educationRecordId && !isEducationDoc) {
      ctx.addIssue({ code: 'custom', path: ['educationRecordId'], message: 'Only transcripts and certificates belong to a qualification' });
    }
    if (r.testScoreId && !isTestDoc) {
      ctx.addIssue({ code: 'custom', path: ['testScoreId'], message: 'Only test reports belong to an English test' });
    }
  });
export type CreateUploadRequest = z.input<typeof createUploadRequestSchema>;
export type CreateUploadData = z.output<typeof createUploadRequestSchema>;

export const documentSchema = z.object({
  id: z.uuid(),
  type: documentTypeSchema,
  status: documentStatusSchema,
  educationRecordId: z.uuid().nullable(),
  testScoreId: z.uuid().nullable(),
  fileName: z.string(),
  contentType: z.enum(ALLOWED_UPLOAD_TYPES),
  sizeBytes: z.number().int(),
  rejectionReason: z.string().nullable(),
  uploadedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type DocumentDto = z.infer<typeof documentSchema>;

export const createUploadResponseSchema = z.object({
  document: documentSchema,
  upload: z.object({
    /** Short-lived signed URL. PUT the file bytes here with exactly these headers. */
    url: z.url(),
    method: z.literal('PUT'),
    headers: z.record(z.string(), z.string()),
    expiresAt: z.iso.datetime(),
  }),
});
export type CreateUploadResponse = z.infer<typeof createUploadResponseSchema>;

export const documentListResponseSchema = z.object({ documents: z.array(documentSchema) });
export type DocumentListResponse = z.infer<typeof documentListResponseSchema>;

export const downloadUrlResponseSchema = z.object({ url: z.url(), expiresAt: z.iso.datetime() });
export type DownloadUrlResponse = z.infer<typeof downloadUrlResponseSchema>;
