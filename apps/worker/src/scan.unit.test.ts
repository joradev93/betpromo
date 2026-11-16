/**
 * G7 threshold (confirmed 2026-11-16): `ssr` and `endpoint` resources are fetched with zero
 * browser launches — the Playwright client is never constructed. Also: a scan's requests to one
 * host are spaced by the pacer (asserted on the fake clock, never on wall-clock time).
 */
import type { Fetcher } from '@betpromo/manifest';
import { emptyState } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import type { BrowserLauncher } from './browser-fetcher.ts';
import { Pacer, REQUEST_SPACING_MS, fakeClock } from './pacer.ts';
import type { ScanTarget } from './scan.ts';
import { scanCompetitor } from './scan.ts';
import { listBody, pageHtml, promo, siteManifest, siteParser } from './test/site.ts';
import { TierFetchers } from './tiers.ts';

const ORIGIN = 'http://127.0.0.1:9';
const PROMOS = [
  promo('boost', 'Friday Boost', 'sports'),
  promo('cash', 'Casino Cashback', 'casino'),
];
const TARGET: ScanTarget = {
  competitor_id: 'c1',
  domain: '127.0.0.1',
  active_verticals: ['sports', 'casino'],
  egress: { kind: 'direct' },
};

/** The test site answered from memory: no network in a unit test. */
const memory: Fetcher = (req) => {
  const path = new URL(req.url).pathname;
  const list = /^\/api\/(sports|casino)$/.exec(path);
  if (list !== null) return Promise.resolve({ status: 200, body: listBody(PROMOS, list[1] ?? '') });
  const p = PROMOS.find((x) => path === `/promo/${x.slug}`);
  return Promise.resolve(
    p === undefined ? { status: 404, body: '' } : { status: 200, body: pageHtml(p) },
  );
};

describe('scanCompetitor without a browser', () => {
  it('reads endpoint lists and ssr item pages with zero browser launches', async () => {
    let constructed = 0;
    const launcher: BrowserLauncher = () => {
      constructed += 1;
      return Promise.reject(new Error('the browser must not be constructed'));
    };
    const clock = fakeClock(Date.UTC(2026, 10, 17, 2));
    const fetchers = new TierFetchers(memory, launcher, new Pacer(clock));
    const { scan, report } = await scanCompetitor(
      TARGET,
      siteManifest(ORIGIN, PROMOS),
      emptyState('c1'),
      [],
      { fetchers, parser: siteParser(ORIGIN, () => PROMOS), clock },
    );
    expect(constructed).toBe(0);
    expect(report.browser_launches).toBe(0);
    expect(scan.complete).toBe(true);
    expect(report.items_planned).toBe(2);
    expect(report.items_fetched).toBe(2);
  });

  it('spaces every request to the site by the pacer, never one burst', async () => {
    const clock = fakeClock(Date.UTC(2026, 10, 17, 2));
    const pacer = new Pacer(clock);
    const fetchers = new TierFetchers(memory, () => Promise.reject(new Error('no browser')), pacer);
    await scanCompetitor(TARGET, siteManifest(ORIGIN, PROMOS), emptyState('c1'), [], {
      fetchers,
      parser: siteParser(ORIGIN, () => PROMOS),
      clock,
    });
    // 2 lists + 2 item pages, all to one host.
    expect(pacer.log).toHaveLength(4);
    const gaps = pacer.log.slice(1).map((e, i) => e.at - (pacer.log[i]?.at ?? 0));
    expect(gaps.every((g) => g >= REQUEST_SPACING_MS)).toBe(true);
  });
});
