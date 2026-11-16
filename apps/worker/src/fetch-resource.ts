/**
 * Server-side requests for `ssr` and `endpoint` resources (S07; S08 builds the fetcher on it).
 * Plain HTTP, no cookies, no browser. The manifest format and replay logic are imported from
 * @betpromo/manifest — the worker defines none of its own.
 *
 * A manifest is data posted from a browser, so a request it describes is never sent to a private
 * address, redirects are followed only to allowed hosts, and bodies are capped (review I7). A
 * host name that resolves to a private address is not caught here (DNS); S08 owns egress.
 */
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
}

const PRIVATE_V4 = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^0\./,
];

export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return PRIVATE_V4.some((re) => re.test(h));
  if (h.includes(':')) return h === '::1' || h === '::' || /^(fc|fd|fe8|fe9|fea|feb)/.test(h);
  return false;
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
  const check = (url: URL): void => {
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
      throw new Error(`not an http(s) URL: ${url.href}`);
    if (opts.allowLocal !== true && isPrivateHost(url.hostname)) {
      throw new Error(`refused: ${url.hostname} is a private address`);
    }
  };
  return async (req) => {
    const headers: Record<string, string> = {};
    if (req.content_type !== undefined) headers['content-type'] = req.content_type;
    if (opts.userAgent !== undefined) headers['user-agent'] = opts.userAgent;
    let url = new URL(req.url);
    let method = req.method;
    let body = req.body;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      check(url);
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
      return { status: response.status, body: await readCapped(response) };
    }
    throw new Error(`more than ${MAX_REDIRECTS} redirects`);
  };
}
