/** `attachment` with an ASCII fallback and an RFC 5987 UTF-8 name. Never inline: no rendering of uploaded files. */
export function contentDisposition(fileName: string): string {
  const ascii =
    fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\;]/g, '_') ||
    'document';
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
