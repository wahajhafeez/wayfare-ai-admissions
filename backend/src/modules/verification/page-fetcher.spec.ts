import {
  hashContent,
  isPublicAddress,
  isSafeTarget,
  pinnedLookup,
  robotsAllows,
  visibleText,
} from './page-fetcher.js';

describe('page fetcher target checks (SSRF)', () => {
  it('refuses private, loopback, link-local and metadata addresses', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fe80::1',
      'fd00::1',
      '::ffff:10.0.0.1',
      '::10.0.0.1', // IPv4-compatible
      '::ffff:0:a00:1',
      '64:ff9b::a00:1', // NAT64
      '64:ff9b:1::1',
      '2002:a00:1::1', // 6to4
      '2001::1', // Teredo
      '2001:db8::1',
      'fec0::1',
      'ff02::1',
      'not-an-ip',
    ])
      expect(isPublicAddress(ip), ip).toBe(false);
    for (const ip of ['8.8.8.8', '2606:4700:4700::1111', '::ffff:8.8.8.8'])
      expect(isPublicAddress(ip), ip).toBe(true);
  });

  it('needs https and a host that resolves only to public addresses', async () => {
    const to =
      (...ips: string[]) =>
      async () =>
        ips;
    const ok = (url: string, ips: string[]) =>
      isSafeTarget(new URL(url), to(...ips));
    expect(await ok('https://www.tudelft.nl/x', ['8.8.8.8'])).toBe(true);
    expect(await ok('http://www.tudelft.nl/x', ['8.8.8.8'])).toBe(false);
    expect(await ok('https://internal.example/x', ['10.0.0.5'])).toBe(false);
    // One private address among several is enough to refuse.
    expect(await ok('https://mixed.example/', ['8.8.8.8', '127.0.0.1'])).toBe(
      false,
    );
    expect(await ok('https://127.0.0.1/', [])).toBe(false);
    expect(await ok('https://[::1]/', [])).toBe(false);
    expect(await ok('https://user:pw@example.org/', ['8.8.8.8'])).toBe(false);
    expect(
      await isSafeTarget(new URL('https://nx.example/'), async () => {
        throw new Error('ENOTFOUND');
      }),
    ).toBe(false);
  });
});

describe('pinned DNS lookup', () => {
  // The lookup used for the connection itself refuses a name that resolves to a private
  // address, whatever an earlier check saw (DNS rebinding).
  it('refuses localhost at connect time', async () => {
    const error = await new Promise<Error | null>((resolve) =>
      pinnedLookup('localhost', {}, (e) => resolve(e)),
    );
    expect(error?.message).toMatch(/Refused non-public address/);
  });
});

describe('page fetcher helpers', () => {
  it('follows the most specific robots.txt group and the longest matching rule', () => {
    const robots = [
      'User-agent: *',
      'Disallow: /intranet',
      'Allow: /intranet/public',
      '',
      'User-agent: SomeOtherBot',
      'Disallow: /',
    ].join('\n');
    expect(robotsAllows(robots, '/en/admission')).toBe(true);
    expect(robotsAllows(robots, '/intranet/staff')).toBe(false);
    expect(robotsAllows(robots, '/intranet/public/page')).toBe(true);
    expect(
      robotsAllows(
        'User-agent: WayfareVerifier\nDisallow: /\n\nUser-agent: *\nAllow: /',
        '/x',
      ),
    ).toBe(false);
    expect(robotsAllows('', '/anything')).toBe(true);
    // Wildcard rules are treated as prefixes, so we err towards not fetching.
    expect(robotsAllows('User-agent: *\nDisallow: /*.pdf', '/doc.pdf')).toBe(
      false,
    );
  });

  it('hashes what a reader sees, not markup, scripts or spacing', () => {
    const a =
      '<html><head><style>p{color:red}</style><script>track()</script></head><body><p>Deadline: 15 January 2027</p></body></html>';
    const b =
      '<html><body>\n  <div class="new-layout"><p>Deadline:   15 January 2027</p></div><!-- cms --></body></html>';
    const c = '<html><body><p>Deadline: 1 April 2027</p></body></html>';
    expect(visibleText(a)).toBe('Deadline: 15 January 2027');
    expect(hashContent('text/html', Buffer.from(a))).toBe(
      hashContent('text/html; charset=utf-8', Buffer.from(b)),
    );
    expect(hashContent('text/html', Buffer.from(a))).not.toBe(
      hashContent('text/html', Buffer.from(c)),
    );
    expect(hashContent('application/pdf', Buffer.from('%PDF-1.7 a'))).not.toBe(
      hashContent('application/pdf', Buffer.from('%PDF-1.7 b')),
    );
  });
});
