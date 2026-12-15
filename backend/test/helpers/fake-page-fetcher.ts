import type {
  FetchResult,
  PageFetcher,
} from '../../src/modules/verification/page-fetcher.js';

/** Scripted page fetches for re-verification tests. Unknown URLs fail with a network error. */
export class FakePageFetcher implements PageFetcher {
  private readonly results = new Map<string, FetchResult[]>();
  readonly calls: string[] = [];

  /** Queue results for a URL; the last one repeats. */
  respond(url: string, ...results: FetchResult[]): void {
    this.results.set(url, results);
  }

  fetchHash(url: string): Promise<FetchResult> {
    this.calls.push(url);
    const queue = this.results.get(url);
    if (!queue?.length) {
      return Promise.resolve({ ok: false, reason: 'network', transient: true });
    }
    const next = queue.length > 1 ? queue.shift() : queue[0];
    return Promise.resolve(
      next ?? { ok: false, reason: 'network', transient: true },
    );
  }
}
