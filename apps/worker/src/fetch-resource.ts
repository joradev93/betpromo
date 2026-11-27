/**
 * Server-side requests for `ssr` and `endpoint` resources (S07; S08 builds the fetcher on it).
 * Plain HTTP, no cookies, no browser. The manifest format and replay logic are imported from
 * @betpromo/manifest — the worker defines none of its own.
 *
 * A manifest is data posted from a browser, so a request it describes is never sent to a private
 * address, redirects are followed only to allowed hosts, and bodies are capped (review I7). A
 * host name is looked up first, on every hop, and refused when any of its addresses is private.
 * That check does not stop DNS rebinding (an answer that changes between the check and the
 * connect); a guard at the connection level is a later change.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { Fetcher } from '@betpromo/manifest';

export const MAX_RESPONSE_BYTES = 5_000_000;
const MAX_REDIRECTS = 5;

export interface FetcherOptions {
  readonly userAgent?: string;
  readonly timeoutMs?: number;
  /** Allows loopback and private hosts: tests and the local e2e site only. */
  readonly allowLocal?: boolean;
  /** Hosts a redirect may lead to; every host when absent. */
  readonly allowHost?: (host: string) => boolean;
  /** DNS: the addresses of a host name (tests inject one; no lookup leaves the machine). */
  readonly resolve?: Resolve;
}

export type Resolve = (host: string) => Promise<readonly string[]>;

export const defaultResolve: Resolve = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

const PRIVATE_V4 = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^0\./,
];

const CGNAT = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;

const privateV4 = (ip: string): boolean => PRIVATE_V4.some((re) => re.test(ip)) || CGNAT.test(ip);

/** The eight 16-bit groups of an IPv6 address (a dotted IPv4 tail allowed), or undefined. */
function ipv6Groups(ip: string): number[] | undefined {
  let text = ip;
  const tail = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (tail !== null) {
    const [a, b, c, d] = tail.slice(1).map(Number) as [number, number, number, number];
    if ([a, b, c, d].some((n) => n > 255)) return undefined;
    text = `${text.slice(0, tail.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return undefined;
  const part = (h: string | undefined): string[] =>
    h === undefined || h === '' ? [] : h.split(':');
  const head = part(halves[0]);
  const rest = part(halves[1]);
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return undefined;
  const groups = [...head, ...Array<string>(fill).fill('0'), ...rest];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return undefined;
  return groups.map((g) => parseInt(g, 16));
}

/**
 * IPv6 that reaches a private address: loopback, unspecified, unique-local, link-local,
 * site-local, and the forms that carry an IPv4 address (mapped `::ffff:a.b.c.d`, compatible
 * `::a.b.c.d`, NAT64 `64:ff9b::a.b.c.d`) when that IPv4 address is private. The URL parser writes
 * the IPv4 part in hex (`[::ffff:a00:1]`), so the groups are read, not the spelling.
 */
function privateV6(ip: string): boolean {
  const g = ipv6Groups(ip);
  if (g === undefined) return true; // not readable as an address: never reached
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g;
  const first5Zero = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0;
  if (first5Zero && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) return true;
  if ((g0 & 0xfe00) === 0xfc00 || (g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;
  const v4 = `${String(g6 >> 8)}.${String(g6 & 255)}.${String(g7 >> 8)}.${String(g7 & 255)}`;
  const mapped = first5Zero && g5 === 0xffff;
  const compatible = first5Zero && g5 === 0;
  const nat64 = g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
  return (mapped || compatible || nat64) && privateV4(v4);
}

export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return privateV4(h);
  if (h.includes(':')) return privateV6(h);
  return false;
}

/** A resolved address that must not be reached: the same rules as an address literal. */
export function isPrivateAddress(ip: string): boolean {
  return isPrivateHost(ip);
}

/** Why a host name must not be reached after its DNS lookup. */
export interface HostRefusal {
  /** `private`: an address is private. `unresolved`: no answer, an error or no address. */
  readonly kind: 'private' | 'unresolved';
  readonly message: string;
}

/** How long a lookup may take; one without an answer by then is refused. */
export const DNS_TIMEOUT_MS = 3_000;

/** The addresses of a name, or why it does not resolve (an error, no answer in time, none). */
async function lookupWithin(
  h: string,
  resolve: Resolve,
  timeoutMs: number,
): Promise<readonly string[] | HostRefusal> {
  const unresolved = (why = ''): HostRefusal => ({
    kind: 'unresolved',
    message: `${h} does not resolve${why}`,
  });
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>((done) => {
    timer = setTimeout(() => done('late'), timeoutMs);
  });
  let addresses: readonly string[] | 'late';
  try {
    addresses = await Promise.race([resolve(h), late]);
  } catch {
    return unresolved();
  } finally {
    clearTimeout(timer);
  }
  if (addresses === 'late') return unresolved(` (no answer in ${String(timeoutMs)} ms)`);
  if (addresses.length === 0) return unresolved();
  return addresses;
}

const privateAnswer = (h: string, addresses: readonly string[]): HostRefusal | undefined => {
  const bad = addresses.find(isPrivateAddress);
  return bad === undefined
    ? undefined
    : { kind: 'private', message: `${h} resolves to a private address (${bad})` };
};

/**
 * Why `host` must not be reached after a DNS lookup, or undefined. Address literals and
 * `localhost` are the literal check's job and are not looked up. A host that does not resolve is
 * refused too: nothing may be sent to a name whose address was not checked.
 */
export async function privateResolution(
  host: string,
  resolve: Resolve,
  timeoutMs: number = DNS_TIMEOUT_MS,
): Promise<HostRefusal | undefined> {
  const h = host.replace(/^\[|\]$/g, '');
  if (isIP(h) !== 0 || isPrivateHost(h)) return undefined;
  const answer = await lookupWithin(h, resolve, timeoutMs);
  return 'kind' in answer ? answer : privateAnswer(h, answer);
}

export type CheckedHost =
  | { readonly ok: true; readonly addresses: readonly string[] }
  | { readonly ok: false; readonly refusal: HostRefusal };

/**
 * The addresses `host` may be connected to, all checked, or why none may. A connection made to
 * one of these addresses (never to the name, which would be looked up again) cannot be moved to
 * a private address by a DNS answer that changes in between. allowLocal lets private addresses
 * through (tests and the local e2e site), never a host that does not resolve.
 */
export async function checkedAddresses(
  host: string,
  resolve: Resolve,
  allowLocal: boolean,
  timeoutMs: number = DNS_TIMEOUT_MS,
): Promise<CheckedHost> {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (isIP(h) !== 0) {
    return allowLocal || !isPrivateHost(h)
      ? { ok: true, addresses: [h] }
      : { ok: false, refusal: { kind: 'private', message: `${h} is a private address` } };
  }
  if (!allowLocal && isPrivateHost(h)) {
    return { ok: false, refusal: { kind: 'private', message: `${h} is a private address` } };
  }
  const answer = await lookupWithin(h, resolve, timeoutMs);
  if ('kind' in answer) return { ok: false, refusal: answer };
  const refusal = allowLocal ? undefined : privateAnswer(h, answer);
  return refusal === undefined ? { ok: true, addresses: answer } : { ok: false, refusal };
}

async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (reader === undefined) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error(`response over ${MAX_RESPONSE_BYTES} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function nodeFetcher(opts: FetcherOptions = {}): Fetcher {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const resolve = opts.resolve ?? defaultResolve;
  const check = async (url: URL): Promise<void> => {
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new Error(`not an http(s) URL: ${url.href}`);
    if (opts.allowLocal === true) return;
    if (isPrivateHost(url.hostname)) {
      throw new Error(`refused: ${url.hostname} is a private address`);
    }
    const refusal = await privateResolution(url.hostname, resolve);
    if (refusal !== undefined) throw new Error(`refused: ${refusal.message}`);
  };
  return async (req) => {
    const headers: Record<string, string> = {};
    if (req.content_type !== undefined) headers['content-type'] = req.content_type;
    if (opts.userAgent !== undefined) headers['user-agent'] = opts.userAgent;
    let url = new URL(req.url);
    let method = req.method;
    let body = req.body;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await check(url);
      const response = await fetch(url, {
        method,
        headers,
        ...(body === undefined ? {} : { body }),
        redirect: 'manual',
        credentials: 'omit',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location !== null) {
        await response.body?.cancel();
        const next = new URL(location, url);
        if (opts.allowHost !== undefined && !opts.allowHost(next.hostname)) {
          throw new Error(`refused: redirect to ${next.hostname} is not allowed`);
        }
        if (
          response.status === 303 ||
          ((response.status === 301 || response.status === 302) && method === 'POST')
        ) {
          method = 'GET';
          body = undefined;
        }
        url = next;
        continue;
      }
      return { status: response.status, body: await readCapped(response), url: url.href };
    }
    throw new Error(`more than ${MAX_REDIRECTS} redirects`);
  };
}
