import { lookup } from 'node:dns';
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo, LookupFunction } from 'node:net';
import { gzipSync } from 'node:zlib';
import { hashContent, HttpPageFetcher } from './page-fetcher.js';

/** The real fetcher against a plain local server: only the transport and the address check differ. */
class LocalFetcher extends HttpPageFetcher {
  protected override readonly transport = httpRequest as never;
  protected override readonly lookup = lookup as LookupFunction;
  blocked = new Set<string>();
  protected override async isSafe(url: URL) {
    return !this.blocked.has(url.pathname);
  }
}

describe('HttpPageFetcher', () => {
  let server: Server;
  let base: string;
  let robots = 'User-agent: *\nAllow: /';
  const page =
    '<html><body><h1>Admission</h1><script>x()</script></body></html>';

  beforeAll(async () => {
    server = createServer((req, res) => {
      switch (req.url) {
        case '/robots.txt':
          return res.end(robots);
        case '/page':
          res.setHeader('content-type', 'text/html');
          return res.end(page);
        case '/gzip':
          res.setHeader('content-type', 'text/html');
          res.setHeader('content-encoding', 'gzip');
          return res.end(gzipSync(page));
        case '/moved':
          res.statusCode = 302;
          res.setHeader('location', '/page');
          return res.end();
        case '/to-internal':
          res.statusCode = 302;
          res.setHeader('location', '/internal');
          return res.end();
        case '/internal':
          return res.end('secret');
        case '/loop':
          res.statusCode = 302;
          res.setHeader('location', '/loop');
          return res.end();
        case '/bomb':
          // 6 MB of zeros is a few KB compressed: the cap must count decompressed bytes.
          res.setHeader('content-encoding', 'gzip');
          return res.end(gzipSync(Buffer.alloc(6 * 1024 * 1024)));
        case '/big':
          return res.end(Buffer.alloc(6 * 1024 * 1024)); // chunked, no content-length
        case '/gone':
          res.statusCode = 404;
          return res.end();
        default:
          res.statusCode = 500;
          return res.end();
      }
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((r) => server.close(r)));

  const expected = hashContent('text/html', Buffer.from(page));

  it('hashes the visible text, plain or compressed, and follows a redirect', async () => {
    const f = new LocalFetcher();
    for (const path of ['/page', '/gzip', '/moved'])
      expect(await f.fetchHash(base + path), path).toEqual({
        ok: true,
        contentHash: expected,
      });
  });

  it('checks every redirect hop again and gives up on a loop', async () => {
    const f = new LocalFetcher();
    f.blocked.add('/internal');
    expect(await f.fetchHash(`${base}/to-internal`)).toMatchObject({
      ok: false,
      reason: 'http',
    });
    expect(await f.fetchHash(`${base}/loop`)).toMatchObject({ ok: false });
  });

  it('caps the body by decompressed size, with or without a content-length', async () => {
    const f = new LocalFetcher();
    for (const path of ['/bomb', '/big'])
      expect(await f.fetchHash(base + path), path).toMatchObject({
        ok: false,
        reason: 'too_large',
      });
  });

  it('reports http errors and respects robots.txt', async () => {
    const f = new LocalFetcher();
    expect(await f.fetchHash(`${base}/gone`)).toMatchObject({
      ok: false,
      status: 404,
      transient: false,
    });
    robots = 'User-agent: *\nDisallow: /page';
    expect(await f.fetchHash(`${base}/page`)).toMatchObject({
      ok: false,
      reason: 'robots',
    });
    robots = 'User-agent: *\nAllow: /';
  });
});
