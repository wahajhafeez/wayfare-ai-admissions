import { createHash } from 'node:crypto';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { Injectable, Logger } from '@nestjs/common';
import { safeError } from '../../common/http/safe-error.js';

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
/** One deadline for the whole check (robots.txt + page + redirects), well inside the job's expiry. */
const OVERALL_TIMEOUT_MS = 60_000;

/**
 * DNS lookup used for the connection itself: the socket only ever connects to an address that
 * was checked here. This closes DNS rebinding (a name that answers "public" when checked and
 * "169.254.169.254" when connected), which a check-then-fetch cannot.
 */
export const pinnedLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    const list = addresses as LookupAddress[];
    const bad = list.find((a) => !isPublicAddress(a.address));
    if (bad || list.length === 0) {
      return callback(
        Object.assign(new Error(`Refused non-public address for ${hostname}`), {
          code: 'ENOTFOUND',
        }),
        '',
        0,
      );
    }
    if ((options as { all?: boolean }).all)
      return (callback as unknown as (e: null, a: LookupAddress[]) => void)(
        null,
        list,
      );
    const first = list[0];
    if (!first) return callback(new Error('No address'), '', 0);
    callback(null, first.address, first.family);
  });
};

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
// IPv6 is the other way round: only global unicast (2000::/3) is allowed, minus the ranges that
// tunnel or translate to IPv4 (6to4, Teredo) and the documentation range. Everything else
// (loopback, ULA, link-local, IPv4-compatible, NAT64, site-local, multicast) is refused.
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');
const TUNNEL_V6 = new BlockList();
for (const [net, bits] of [
  ['2001::', 32], // Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4
] as const)
  TUNNEL_V6.addSubnet(net, bits, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  // IPv4-mapped IPv6 (::ffff:10.0.0.1) is judged as the IPv4 address it carries.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped?.[1]) return !PRIVATE.check(mapped[1], 'ipv4');
  if (family === 4) return !PRIVATE.check(address, 'ipv4');
  return GLOBAL_V6.check(address, 'ipv6') && !TUNNEL_V6.check(address, 'ipv6');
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

  // Seams for the unit test only (a plain local server); production always uses these defaults.
  protected readonly transport: typeof request = request;
  protected readonly lookup: LookupFunction = pinnedLookup;
  protected isSafe(url: URL): Promise<boolean> {
    return isSafeTarget(url);
  }

  async fetchHash(url: string): Promise<FetchResult> {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return { ok: false, reason: 'http', transient: false };
    }
    if (!(await this.isSafe(target)))
      return { ok: false, reason: 'http', transient: false };

    try {
      const deadline = AbortSignal.timeout(OVERALL_TIMEOUT_MS);
      const robots = await this.get(
        new URL('/robots.txt', target.origin).toString(),
        deadline,
      );
      if (
        robots.ok &&
        !robotsAllows(robots.text, target.pathname + target.search)
      ) {
        return { ok: false, reason: 'robots', transient: false };
      }
      // A missing or broken robots.txt means no restrictions (RFC 9309 §2.3.1.3).

      const page = await this.get(url, deadline);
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
        { host: target.host, error: safeError(error) },
        'Source fetch failed',
      );
      return { ok: false, reason: 'network', transient: true };
    }
  }

  /**
   * GET with redirects followed by hand, so every hop is checked again (https, public address).
   * The connection uses `pinnedLookup`, so the address that was checked is the one connected to.
   * The body is read as a stream so the size cap also holds without a content-length.
   */
  private async get(url: string, deadline: AbortSignal) {
    let current = new URL(url);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      // The DNS check below is not covered by the request's signal, so the deadline is checked here.
      deadline.throwIfAborted();
      if (!(await this.isSafe(current)))
        return { ok: false as const, status: 0, tooLarge: false };
      const res = await this.once(current, deadline);
      if (res.redirectTo) {
        current = new URL(res.redirectTo, current);
        continue;
      }
      if (res.tooLarge)
        return { ok: false as const, status: res.status, tooLarge: true };
      if (res.status < 200 || res.status >= 300)
        return { ok: false as const, status: res.status, tooLarge: false };
      return {
        ok: true as const,
        status: res.status,
        contentType: res.contentType,
        body: res.body,
        text: res.body.toString('utf8'),
      };
    }
    // Still redirecting after MAX_REDIRECTS hops.
    return { ok: false as const, status: 0, tooLarge: false };
  }

  private once(
    url: URL,
    deadline: AbortSignal,
  ): Promise<{
    status: number;
    redirectTo?: string;
    tooLarge: boolean;
    contentType: string;
    body: Buffer;
  }> {
    return new Promise((resolve, reject) => {
      const req = this.transport(
        url,
        {
          method: 'GET',
          lookup: this.lookup,
          signal: AbortSignal.any([deadline, AbortSignal.timeout(TIMEOUT_MS)]),
          headers: {
            'user-agent': USER_AGENT,
            accept: 'text/html,application/pdf;q=0.9,*/*;q=0.5',
            'accept-encoding': 'gzip, deflate, br',
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          const base = {
            status,
            tooLarge: false,
            contentType: '',
            body: Buffer.alloc(0),
          };
          const location = res.headers.location;
          if (status >= 300 && status < 400 && location) {
            res.resume();
            return resolve({ ...base, redirectTo: location });
          }
          if (Number(res.headers['content-length'] ?? 0) > MAX_BYTES) {
            res.destroy();
            return resolve({ ...base, tooLarge: true });
          }
          const encoding = String(
            res.headers['content-encoding'] ?? '',
          ).toLowerCase();
          const decoder =
            encoding === 'gzip'
              ? createGunzip()
              : encoding === 'br'
                ? createBrotliDecompress()
                : encoding === 'deflate'
                  ? createInflate()
                  : null;
          const stream = decoder ? res.pipe(decoder) : res;
          const chunks: Buffer[] = [];
          let received = 0;
          // The cap counts decompressed bytes, so a small "zip bomb" response can't get past it.
          stream.on('data', (chunk: Buffer) => {
            received += chunk.byteLength;
            if (received > MAX_BYTES) {
              res.destroy();
              resolve({ ...base, tooLarge: true });
            } else chunks.push(chunk);
          });
          stream.on('end', () =>
            resolve({
              ...base,
              contentType: String(res.headers['content-type'] ?? ''),
              body: Buffer.concat(chunks),
            }),
          );
          stream.on('error', reject);
          res.on('error', reject);
        },
      );
      req.on('error', reject);
      req.end();
    });
  }
}
