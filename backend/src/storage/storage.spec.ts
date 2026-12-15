import { contentDisposition } from './content-disposition.js';
import { sniffContentType } from './sniff.js';

const bytes = (...b: number[]) => new Uint8Array(b);

describe('sniffContentType', () => {
  it('recognizes PDF, PNG and JPEG by magic bytes', () => {
    expect(sniffContentType(new TextEncoder().encode('%PDF-1.7\n'))).toBe(
      'application/pdf',
    );
    expect(
      sniffContentType(
        bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0),
      ),
    ).toBe('image/png');
    expect(sniffContentType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
  });

  it('rejects anything else, whatever it was called', () => {
    expect(
      sniffContentType(new TextEncoder().encode('<html><script>')),
    ).toBeNull();
    expect(sniffContentType(bytes(0x4d, 0x5a))).toBeNull(); // Windows executable
    expect(sniffContentType(bytes())).toBeNull();
  });
});

describe('contentDisposition', () => {
  it('always forces download and escapes the name', () => {
    expect(contentDisposition('transcript "final".pdf')).toBe(
      `attachment; filename="transcript _final_.pdf"; filename*=UTF-8''transcript%20%22final%22.pdf`,
    );
    expect(contentDisposition('سند.pdf')).toMatch(
      /^attachment; filename="___\.pdf"; filename\*=UTF-8''/,
    );
  });
});
