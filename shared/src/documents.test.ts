import { describe, expect, it } from 'vitest';
import { createUploadRequestSchema, MAX_UPLOAD_BYTES } from './index.js';

const ok = { type: 'passport', fileName: 'passport.pdf', contentType: 'application/pdf', sizeBytes: 1024 } as const;

describe('upload request contract', () => {
  it('keeps only the base file name', () => {
    expect(createUploadRequestSchema.parse({ ...ok, fileName: 'C:\\Users\\me\\..\\passport.pdf' }).fileName).toBe('passport.pdf');
    expect(createUploadRequestSchema.parse({ ...ok, fileName: '../../etc/passwd' }).fileName).toBe('passwd');
  });

  it('allows only PDF, JPEG and PNG up to 10 MB', () => {
    expect(createUploadRequestSchema.safeParse({ ...ok, contentType: 'text/html' }).success).toBe(false);
    expect(createUploadRequestSchema.safeParse({ ...ok, contentType: 'image/heic' }).success).toBe(false);
    expect(createUploadRequestSchema.safeParse({ ...ok, sizeBytes: MAX_UPLOAD_BYTES + 1 }).success).toBe(false);
    expect(createUploadRequestSchema.safeParse({ ...ok, sizeBytes: 0 }).success).toBe(false);
  });

  it('links qualifications and tests only to matching document types', () => {
    const id = '0190b7a2-7c1e-7cc2-9d2e-6a1f2b3c4d5e';
    expect(createUploadRequestSchema.safeParse({ ...ok, educationRecordId: id }).success).toBe(false);
    expect(createUploadRequestSchema.safeParse({ ...ok, type: 'transcript', educationRecordId: id }).success).toBe(true);
    expect(createUploadRequestSchema.safeParse({ ...ok, type: 'transcript', testScoreId: id }).success).toBe(false);
    expect(createUploadRequestSchema.safeParse({ ...ok, type: 'english_test_report', testScoreId: id }).success).toBe(true);
  });
});
