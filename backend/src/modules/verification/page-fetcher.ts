import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { Injectable, Logger } from '@nestjs/common';

export const PAGE_FETCHER = Symbol('PAGE_FETCHER');

export type FetchResult =
  | { ok: true; contentHash: string }
  | {
      ok: false;
      /** robots: the site asks crawlers not to fetch this page; we respect that and never retry. */
      reason: 'robots' | 'http' | 'network' | 'too_large';
      status?: number;
      /** Worth retrying soon (timeouts, 429, 5xx). */
      transient: boolean;
    };

/** Fetches an official page and hashes what a reader sees. Tests use a fake. */
export interface PageFetcher {
  fetchHash(url: string): Promise<FetchResult>;
}

export const USER_AGENT =
  'WayfareVerifier/0.1 (+source re-verification; admin contact on request)';
const TIMEOUT_MS = 20_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

// Addresses the verifier must never fetch: an admin-entered link (or a redirect from one) could
// otherwise make the worker read internal services or cloud metadata (SSRF).
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 127], // unspecified and loopback
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['64:ff9b::', 96],
] as const)
  PRIVATE.addSubnet(net, bits, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  // IPv4-mapped IPv6 (::ffff:10.0.0.1) is judged as the IPv4 address it carries.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped?.[1]) return !PRIVATE.check(mapped[1], 'ipv4');
  return !PRIVATE.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

export type Resolver = (hostname: string) => Promise<string[]>;
const dnsResolver: Resolver = async (hostname) =>
  (await lookup(hostname, { all: true })).map((a) => a.address);

/** https only, and every address the host resolves to must be public. */
export async function isSafeTarget(
  url: URL,
  resolve: Resolver = dnsResolver,
): Promise<boolean> {
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) return isPublicAddress(host);
  try {
    const addresses = await resolve(host);
    return addresses.length > 0 && addresses.every(isPublicAddress);
  } catch {
    return false;
  }
}

/**
 * Hash of the page's visible text (HTML) or raw bytes (PDF and others). Scripts, styles, tags and
 * whitespace are dropped so cosmetic changes don't count; any wording change does.
 */
export function hashContent(contentType: string, body: Buffer): string {
  const isHtml = /html|xml/i.test(contentType);
  const material = isHtml ? visibleText(body.toString('utf8')) : body;
  return createHash('sha256').update(material).digest('hex');
}

export function visibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Minimal robots.txt check (RFC 9309 subset): the most specific group for our agent or `*`,
 * longest matching Allow/Disallow prefix wins. Wildcards are not supported — such rules are
 * treated as plain prefixes, which errs on the side of not fetching.
 */
export function robotsAllows(
  robotsTxt: string,
  path: string,
  agent = 'wayfareverifier',
): boolean {
  type Group = {
    agents: string[];
    rules: { allow: boolean; prefix: string }[];
  };
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1]!.toLowerCase(); // the regex always captures group 1
    const value = (m[2] ?? '').trim();
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === 'allow' || field === 'disallow') && current) {
      lastWasAgent = false;
      if (value)
        current.rules.push({
          allow: field === 'allow',
          prefix: value.replace(/\*.*$/, ''),
        });
    } else {
      lastWasAgent = false;
    }
  }
  const mine = groups.filter((g) =>
    g.agents.some((a) => a !== '*' && agent.includes(a)),
  );
  const rules = (
    mine.length ? mine : groups.filter((g) => g.agents.includes('*'))
  ).flatMap((g) => g.rules);
  let best: { allow: boolean; prefix: string } | undefined;
  for (const r of rules) {
    if (
      path.startsWith(r.prefix) &&
      (!best ||
        r.prefix.length > best.prefix.length ||
        (r.prefix.length === best.prefix.length && r.allow))
    ) {
      best = r;
    }
  }
  return best ? best.allow : true;
}

@Injectable()
export class HttpPageFetcher implements PageFetcher {
  private readonly logger = new Logger(HttpPageFetcher.name);

  async fetchHash(url: string): Promise<FetchResult> {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return { ok: false, reason: 'http', transient: false };
    }
    if (target.protocol !== 'https:')
      return { ok: false, reason: 'http', transient: false };

    try {
      const robots = await this.get(
        new URL('/robots.txt', target.origin).toString(),
      );
      if (
        robots.ok &&
        !robotsAllows(robots.text, target.pathname + target.search)
      ) {
        return { ok: false, reason: 'robots', transient: false };
      }
      // A missing or broken robots.txt means no restrictions (RFC 9309 §2.3.1.3).

      const page = await this.get(url);
      if (!page.ok) {
        const transient = page.status === 429 || page.status >= 500;
        return {
          ok: false,
          reason: page.tooLarge ? 'too_large' : 'http',
          status: page.status,
          transient,
        };
      }
      return {
        ok: true,
        contentHash: hashContent(page.contentType, page.body),
      };
    } catch (error) {
      this.logger.warn(
        { host: target.host, error: String(error) },
        'Source fetch failed',
      );
      return { ok: false, reason: 'network', transient: true };
    }
  }

  /**
   * GET with redirects followed by hand, so every hop is checked again (https, public address),
   * and with the body read as a stream so the size cap also holds without a content-length.
   * A DNS answer can still change between the check and the connection; the worker's network
   * rules are the second line of defence in production.
   */
  private async get(url: string) {
    let current = new URL(url);
    let res: Response | undefined;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!(await isSafeTarget(current)))
        return { ok: false as const, status: 0, tooLarge: false };
      res = await fetch(current, {
        headers: {
          'user-agent': USER_AGENT,
          accept: 'text/html,application/pdf;q=0.9,*/*;q=0.5',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const location = res.headers.get('location');
      if (res.status < 300 || res.status >= 400 || !location) break;
      await res.body?.cancel();
      current = new URL(location, current);
      res = undefined;
    }
    // Still redirecting after MAX_REDIRECTS hops.
    if (!res) return { ok: false as const, status: 0, tooLarge: false };

    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > MAX_BYTES) {
      await res.body?.cancel();
      return { ok: false as const, status: res.status, tooLarge: true };
    }
    const chunks: Uint8Array[] = [];
    let received = 0;
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > MAX_BYTES) {
          await reader.cancel();
          return { ok: false as const, status: res.status, tooLarge: true };
        }
        chunks.push(value);
      }
    }
    const body = Buffer.concat(chunks);
    if (!res.ok)
      return { ok: false as const, status: res.status, tooLarge: false };
    return {
      ok: true as const,
      status: res.status,
      contentType: res.headers.get('content-type') ?? '',
      body,
      text: body.toString('utf8'),
    };
  }
}
