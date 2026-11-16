/**
 * The `browser` tier (S08): the last tier of the cascade, used only when plain HTTP cannot read a
 * resource. Headless Chromium from the Playwright install, no stored cookies, private addresses
 * refused unless allowed (tests and the local e2e site only).
 *
 * A GET is read as the browser builds the page. Any other request (an endpoint call) is made from
 * inside a page of the same origin, so it carries what that origin's page set up (cookies from a
 * passed challenge), the way the site's own app makes it.
 */
import type { Fetcher } from '@betpromo/manifest';
import { chromium } from 'playwright';
import { isPrivateHost } from './fetch-resource.ts';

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

function refuseFinal(href: string, allowLocal: boolean | undefined): void {
  const reason = blockedRequest(href, allowLocal === true);
  if (reason !== undefined) throw new Error(`refused: ${reason}`);
}

const PAGE_TIMEOUT_MS = 45_000;

export function playwrightLauncher(opts: { readonly allowLocal?: boolean } = {}): BrowserLauncher {
  return async () => {
    const browser = await chromium.launch();
    const context = await browser.newContext();
    // Every request the browser makes (redirects, scripts, frames, in-page fetch) is checked, not
    // only the first URL: a manifest is data from a browser and must not reach a private address.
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
      const page = await context.newPage();
      try {
        if (req.method === 'GET') {
          const response = await page.goto(url.href, {
            waitUntil: 'networkidle',
            timeout: PAGE_TIMEOUT_MS,
          });
          refuseFinal(page.url(), opts.allowLocal);
          const type = response?.headers()['content-type'] ?? '';
          // An endpoint's JSON is returned as sent, not as the viewer page Chromium wraps it in.
          const body =
            response !== null && !type.includes('html')
              ? await response.text()
              : await page.content();
          return { status: response?.status() ?? 0, body };
        }
        await page.goto(url.origin, { waitUntil: 'networkidle', timeout: PAGE_TIMEOUT_MS });
        refuseFinal(page.url(), opts.allowLocal);
        return await page.evaluate(
          async ({ href, method, body, contentType }) => {
            // Runs inside the page: the browser's own fetch, with the page's cookies.
            const res = await globalThis.fetch(href, {
              method,
              credentials: 'include',
              ...(body === null ? {} : { body }),
              ...(contentType === null ? {} : { headers: { 'content-type': contentType } }),
            });
            return { status: res.status, body: await res.text() };
          },
          {
            href: url.href,
            method: req.method,
            body: req.body ?? null,
            contentType: req.content_type ?? null,
          },
        );
      } finally {
        await page.close();
      }
    };
    return { fetch: fetchPage, close: () => browser.close() };
  };
}
