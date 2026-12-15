import { hashContent, robotsAllows, visibleText } from './page-fetcher.js';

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
