/**
 * The `browser` tier (S08): the last tier of the cascade, used only when plain HTTP cannot read a
 * resource. Headless Chromium from the Playwright install, no stored cookies, private addresses
 * refused unless allowed (tests and the local e2e site only).
 *
 * Every connection Chromium makes goes through the egress proxy (egress-proxy.ts), which checks
 * the resolved address and connects only to it: a redirect to a private address is refused before
 * it is sent, not only after its answer came back.
 *
 * A GET is read as the browser builds the page. Any other request (an endpoint call) is made from
 * inside a page of the same origin, so it carries what that origin's page set up (cookies from a
 * passed challenge), the way the site's own app makes it.
 */
import type { Fetcher } from '@betpromo/manifest';
import type { BrowserContext, Page, Request } from 'playwright';
import { chromium } from 'playwright';
import type { Dial, Refusal } from './egress-proxy.ts';
import { startEgressProxy } from './egress-proxy.ts';
import type { Resolve } from './fetch-resource.ts';
import { MAX_RESPONSE_BYTES, isPrivateHost } from './fetch-resource.ts';

export interface BrowserSession {
  readonly fetch: Fetcher;
  close(): Promise<void>;
}

export type BrowserLauncher = () => Promise<BrowserSession>;

/** Why the browser must not request `href`, or undefined. Resolved DNS is not checked here. */
export function blockedRequest(href: string, allowLocal = false): string | undefined {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return `not a URL: ${href}`;
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:') return undefined;
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return `not an http(s) URL: ${href}`;
  if (!allowLocal && isPrivateHost(url.hostname)) return `${url.hostname} is a private address`;
  return undefined;
}

const bareHost = (hostname: string): string => hostname.toLowerCase().replace(/^\[|\]$/g, '');

const hostOf = (href: string): string | undefined => {
  try {
    return bareHost(new URL(href).hostname);
  } catch {
    return undefined; // about:blank, chrome-error:// — no host
  }
};

/**
 * The hosts the requests of one call went to, every redirect hop included: the main-frame
 * navigations of a page, or the requests of one in-page fetch. Only a refusal for one of these
 * hosts explains the call's failure; a refused third-party resource or another page's poller does
 * not.
 */
function watchHosts(
  page: Page,
  belongs: (r: Request) => boolean,
  first: string,
): { readonly hosts: Set<string>; stop(): void } {
  const hosts = new Set<string>([first]);
  const on = (r: Request): void => {
    if (!belongs(r)) return;
    const h = hostOf(r.url());
    if (h !== undefined) hosts.add(h);
  };
  page.on('request', on);
  return { hosts, stop: () => page.off('request', on) };
}

const mainNavigation =
  (page: Page) =>
  (r: Request): boolean => {
    try {
      return r.isNavigationRequest() && r.frame() === page.mainFrame();
    } catch {
      return false; // a service worker request has no frame
    }
  };

/** A request that is `href` or a redirect hop that started at `href`. */
const startedAt =
  (href: string) =>
  (r: Request): boolean => {
    let root = r;
    for (let p = r.redirectedFrom(); p !== null; p = p.redirectedFrom()) root = p;
    return root.url() === href;
  };

/** A request the egress proxy refused, as the fetch error. */
class RefusedError extends Error {
  constructor(refusal: Refusal) {
    super(`refused: ${refusal.message}`);
  }
}

/** Throws when the proxy refused one of `hosts` since `from`. */
type CheckHosts = (from: number, hosts: ReadonlySet<string>) => void;

const PAGE_TIMEOUT_MS = 45_000;
/**
 * After `load`, how long to wait for the network to go quiet. A page with live data (odds,
 * jackpots) never goes quiet, so this is a short extra wait, not a condition.
 */
export const IDLE_WAIT_MS = 5_000;

/** A browser response as a fetch result: no response is a failed load, the body is capped. */
export function browserResult(
  status: number | undefined,
  body: string,
  url: string,
): { status: number; body: string; url: string } {
  if (status === undefined) throw new Error(`no response for ${url}`);
  if (Buffer.byteLength(body, 'utf8') > MAX_RESPONSE_BYTES) {
    throw new Error(`response over ${String(MAX_RESPONSE_BYTES)} bytes`);
  }
  return { status, body, url };
}

async function open(page: Page, href: string): Promise<Awaited<ReturnType<Page['goto']>>> {
  const response = await page.goto(href, { waitUntil: 'load', timeout: PAGE_TIMEOUT_MS });
  await page.waitForLoadState('networkidle', { timeout: IDLE_WAIT_MS }).catch(() => undefined);
  return response;
}

/** One page per origin, loaded once and reused for that origin's endpoint calls. */
function originPages(
  context: BrowserContext,
  load: (page: Page, origin: string) => Promise<void>,
): (origin: string) => Promise<Page> {
  const pages = new Map<string, Promise<Page>>();
  const crashed = new WeakSet<Page>();
  const originOf = (page: Page): string | undefined => {
    try {
      return new URL(page.url()).origin;
    } catch {
      return undefined;
    }
  };
  return async (origin) => {
    const known = pages.get(origin);
    if (known !== undefined) {
      const page = await known.catch(() => undefined);
      // A page that crashed, closed, or sent itself to another origin is loaded again.
      if (page !== undefined && !page.isClosed() && !crashed.has(page) && originOf(page) === origin)
        return page;
      if (page !== undefined && !page.isClosed()) await page.close();
    }
    const loading = (async () => {
      const page = await context.newPage();
      page.on('crash', () => crashed.add(page));
      try {
        await load(page, origin);
        return page;
      } catch (e) {
        await page.close();
        throw e;
      }
    })();
    pages.set(origin, loading);
    return loading;
  };
}

export function playwrightLauncher(
  opts: {
    readonly allowLocal?: boolean;
    /** DNS for the egress proxy (tests inject one; no lookup leaves the machine). */
    readonly resolve?: Resolve;
    /** How the egress proxy connects to a checked address (tests reach the local site). */
    readonly dial?: Dial;
    /** How long the egress proxy reuses a checked DNS answer (DNS_CACHE_MS when absent). */
    readonly dnsCacheMs?: number;
  } = {},
): BrowserLauncher {
  return async () => {
    const proxy = await startEgressProxy({
      allowLocal: opts.allowLocal === true,
      ...(opts.resolve === undefined ? {} : { resolve: opts.resolve }),
      ...(opts.dial === undefined ? {} : { dial: opts.dial }),
      ...(opts.dnsCacheMs === undefined ? {} : { cacheMs: opts.dnsCacheMs }),
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>>;
    try {
      browser = await chromium.launch({
        // `<-loopback>`: loopback addresses go through the proxy too (Chromium skips them otherwise).
        proxy: { server: proxy.url, bypass: '<-loopback>' },
        args: [
          // WebRTC sends UDP straight to any address a page names; only proxied (TCP) is allowed.
          '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
          // Chromium itself resolves nothing: a path around the proxy fails instead of connecting.
          '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
        ],
      });
    } catch (e) {
      await proxy.close();
      throw e;
    }
    const context = await browser.newContext();
    const refusalsSoFar = (): number => proxy.refusals.length;
    const check: CheckHosts = (from, hosts) => {
      const refusal = proxy.refusals.slice(from).find((r) => hosts.has(r.host));
      if (refusal !== undefined) throw new RefusedError(refusal);
    };
    /** A failed load whose cause was a refusal says so, not "net::ERR_TUNNEL_CONNECTION_FAILED". */
    const explained = async <T>(
      from: number,
      hosts: ReadonlySet<string>,
      work: () => Promise<T>,
    ): Promise<T> => {
      try {
        return await work();
      } catch (e) {
        if (!(e instanceof RefusedError)) check(from, hosts);
        throw e;
      }
    };
    /** Loads `href` in `page`; a refused hop of its navigation is the error. */
    const navigate = async (
      page: Page,
      href: string,
    ): Promise<Awaited<ReturnType<Page['goto']>>> => {
      const watch = watchHosts(page, mainNavigation(page), hostOf(href) ?? '');
      const from = refusalsSoFar();
      try {
        return await explained(from, watch.hosts, async () => {
          const response = await open(page, href);
          check(from, watch.hosts);
          return response;
        });
      } finally {
        watch.stop();
      }
    };
    const pageFor = originPages(context, async (page, origin) => {
      await navigate(page, origin);
    });
    // Schemes and address literals are refused before the request leaves the page; names are
    // checked by the egress proxy.
    await context.route('**/*', (route) =>
      blockedRequest(route.request().url(), opts.allowLocal) === undefined
        ? route.continue()
        : route.abort('blockedbyclient'),
    );
    const fetchPage: Fetcher = async (req) => {
      const url = new URL(req.url);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error(`not an http(s) URL: ${url.href}`);
      }
      if (opts.allowLocal !== true && isPrivateHost(url.hostname)) {
        throw new Error(`refused: ${url.hostname} is a private address`);
      }
      if (req.method === 'GET') {
        const page = await context.newPage();
        try {
          const response = await navigate(page, url.href);
          const type = response?.headers()['content-type'] ?? '';
          // An endpoint's JSON is returned as sent, not as the viewer page Chromium wraps it in.
          const body =
            response !== null && !type.includes('html')
              ? await response.text()
              : await page.content();
          return browserResult(response?.status(), body, page.url());
        } finally {
          await page.close();
        }
      }
      const page = await pageFor(url.origin);
      const watch = watchHosts(page, startedAt(url.href), bareHost(url.hostname));
      const from = refusalsSoFar();
      try {
        const res = await explained(from, watch.hosts, () =>
          page.evaluate(
            async ({ href, method, body, contentType }) => {
              // Runs inside the page: the browser's own fetch, with the page's cookies.
              const r = await globalThis.fetch(href, {
                method,
                credentials: 'include',
                ...(body === null ? {} : { body }),
                ...(contentType === null ? {} : { headers: { 'content-type': contentType } }),
              });
              return { status: r.status, body: await r.text(), url: r.url };
            },
            {
              href: url.href,
              method: req.method,
              body: req.body ?? null,
              contentType: req.content_type ?? null,
            },
          ),
        );
        // A same-origin call the proxy refused reads the proxy's 403: that is a refusal.
        check(from, watch.hosts);
        return browserResult(res.status, res.body, res.url);
      } finally {
        watch.stop();
      }
    };
    return {
      fetch: fetchPage,
      close: async () => {
        try {
          await browser.close();
        } finally {
          await proxy.close();
        }
      },
    };
  };
}
