import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES, type AllowedUploadType } from '@wayfare/shared';

const BY_EXTENSION: Record<string, AllowedUploadType> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/**
 * Browsers sometimes report '' or 'image/jpg'. This only picks the label for the signed upload —
 * the API checks the real file bytes afterwards.
 */
export function uploadContentType(file: { name: string; type: string }): AllowedUploadType | null {
  if ((ALLOWED_UPLOAD_TYPES as readonly string[]).includes(file.type)) return file.type as AllowedUploadType;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return BY_EXTENSION[ext] ?? null;
}

/** Friendly pre-check so students don't wait for an upload that will be refused. */
export function precheckFile(file: { name: string; type: string; size: number }): string | null {
  if (!uploadContentType(file)) return 'Choose a PDF, JPG or PNG file.';
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_UPLOAD_BYTES) return 'That file is over 10 MB. Try a scan at lower resolution or a PDF.';
  return null;
}

/**
 * The file a drop brings, or why it cannot be used. One document per upload: a multi-file drop is
 * refused outright rather than silently taking the first, so nothing is uploaded by surprise.
 */
export function pickDroppedFile(
  items: ArrayLike<File> | null | undefined,
): { file: File; problem?: undefined } | { file?: undefined; problem: string } {
  if (!items || items.length === 0) return { problem: 'Drop a PDF, JPG or PNG file.' };
  if (items.length > 1) return { problem: 'Drop one file at a time.' };
  const file = items[0];
  if (!file) return { problem: 'Drop a PDF, JPG or PNG file.' };
  const problem = precheckFile(file);
  return problem ? { problem } : { file };
}

/** PUT to the signed URL with progress (fetch can't report upload progress). Client-only. */
export function putWithProgress(
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onProgress: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Storage responded ${xhr.status}`)));
    xhr.onerror = () => reject(new Error('Network error'));
    // 10 MB on a slow mobile connection can take minutes; after 5 the link has nearly expired anyway.
    xhr.timeout = 5 * 60 * 1000;
    xhr.ontimeout = () => reject(new Error('Upload timed out'));
    xhr.send(file);
  });
}
