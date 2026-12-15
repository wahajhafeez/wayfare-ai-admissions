import type {
  ObjectStorage,
  PresignedUpload,
} from '../../src/storage/object-storage.js';

/** In-memory ObjectStorage. `simulateUpload` stands in for the browser's PUT to the signed URL. */
export class FakeObjectStorage implements ObjectStorage {
  readonly objects = new Map<string, Uint8Array>();
  readonly presignedPuts: {
    key: string;
    contentType: string;
    contentLength: number;
  }[] = [];

  async presignPut(
    key: string,
    opts: {
      contentType: string;
      contentLength: number;
      expiresInSeconds: number;
    },
  ): Promise<PresignedUpload> {
    this.presignedPuts.push({
      key,
      contentType: opts.contentType,
      contentLength: opts.contentLength,
    });
    return {
      url: `https://storage.test/${encodeURIComponent(key)}?signature=fake`,
      headers: { 'content-type': opts.contentType },
      expiresAt: new Date(Date.now() + opts.expiresInSeconds * 1000),
    };
  }

  async presignGet(key: string, opts: { expiresInSeconds: number }) {
    return {
      url: `https://storage.test/${encodeURIComponent(key)}?download=1`,
      expiresAt: new Date(Date.now() + opts.expiresInSeconds * 1000),
    };
  }

  async size(key: string) {
    return this.objects.get(key)?.byteLength ?? null;
  }

  async read(key: string) {
    const bytes = this.objects.get(key);
    if (!bytes) throw new Error(`No object ${key}`);
    return bytes;
  }

  async copy(fromKey: string, toKey: string) {
    const bytes = this.objects.get(fromKey);
    if (!bytes) throw new Error(`No object ${fromKey}`);
    this.objects.set(toKey, bytes);
  }

  async delete(key: string) {
    this.objects.delete(key);
  }

  simulateUpload(key: string, bytes: Uint8Array) {
    this.objects.set(key, bytes);
  }
}
