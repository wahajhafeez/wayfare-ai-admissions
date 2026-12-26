import { describe, expect, it } from 'vitest';
import { formatBytes } from './labels';
import { pickDroppedFile, precheckFile, uploadContentType } from './upload';

describe('upload helpers', () => {
  it('fills in a missing or non-standard browser type from the extension', () => {
    expect(uploadContentType({ name: 'scan.JPG', type: '' })).toBe('image/jpeg');
    expect(uploadContentType({ name: 'scan.jpg', type: 'image/jpg' })).toBe('image/jpeg');
    expect(uploadContentType({ name: 'transcript.pdf', type: 'application/pdf' })).toBe('application/pdf');
    expect(uploadContentType({ name: 'photo.heic', type: 'image/heic' })).toBeNull();
  });

  it('pre-checks type and size', () => {
    expect(precheckFile({ name: 'a.pdf', type: 'application/pdf', size: 1000 })).toBeNull();
    expect(precheckFile({ name: 'a.docx', type: 'application/msword', size: 1000 })).toMatch(/PDF, JPG or PNG/);
    expect(precheckFile({ name: 'a.pdf', type: 'application/pdf', size: 11 * 1024 * 1024 })).toMatch(/over 10 MB/);
  });

  it('takes exactly one acceptable dropped file', () => {
    const pdf = new File(['x'], 'transcript.pdf', { type: 'application/pdf' });
    const doc = new File(['x'], 'cv.docx', { type: 'application/msword' });
    expect(pickDroppedFile([pdf]).file).toBe(pdf);
    expect(pickDroppedFile([]).problem).toMatch(/Drop a PDF/);
    expect(pickDroppedFile(null).problem).toMatch(/Drop a PDF/);
    expect(pickDroppedFile([pdf, pdf]).problem).toMatch(/one file at a time/);
    expect(pickDroppedFile([doc]).problem).toMatch(/PDF, JPG or PNG/);
  });

  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3.4 * 1024 * 1024)).toBe('3.4 MB');
  });
});
