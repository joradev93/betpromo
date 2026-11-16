/**
 * The page as a browser builds it, for a `browser`-tier list (G4 finding: daznbet.fr builds its
 * cards in the browser). Used by the G4 replay; the nightly browser tier is S08's. Headless
 * Chromium from the Playwright install, no cookies, GET only, private addresses refused.
 */
import type { Fetcher } from '@betpromo/manifest';
import { isPrivateHost } from '@betpromo/worker';
import { chromium } from '@playwright/test';

export interface BrowserFetcher {
  readonly fetch: Fetcher;
  close(): Promise<void>;
}

export async function browserFetcher(opts: { allowLocal?: boolean } = {}): Promise<BrowserFetcher> {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const fetch: Fetcher = async (req) => {
    if (req.method !== 'GET') throw new Error('a browser-tier list is read with GET only');
    const url = new URL(req.url);
    if (opts.allowLocal !== true && isPrivateHost(url.hostname)) {
      throw new Error(`refused: ${url.hostname} is a private address`);
    }
    const page = await context.newPage();
    try {
      const response = await page.goto(url.href, { waitUntil: 'networkidle', timeout: 45_000 });
      return { status: response?.status() ?? 0, body: await page.content() };
    } finally {
      await page.close();
    }
  };
  return { fetch, close: () => browser.close() };
}
