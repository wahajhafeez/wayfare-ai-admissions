import type { AllowedUploadType } from '@wayfare/shared';

/**
 * Detects the real type from magic bytes. The browser-declared Content-Type is only a claim;
 * this is what decides whether a file is accepted.
 */
export function sniffContentType(bytes: Uint8Array): AllowedUploadType | null {
  const startsWith = (sig: number[], offset = 0) =>
    sig.every((b, i) => bytes[offset + i] === b);
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'; // %PDF-
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'image/png';
  if (startsWith([0xff, 0xd8, 0xff])) return 'image/jpeg';
  return null;
}
