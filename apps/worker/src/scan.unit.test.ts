/**
 * G7 threshold (confirmed 2026-11-16): `ssr` and `endpoint` resources are fetched with zero
 * browser launches — the Playwright client is never constructed. Also: a scan's requests to one
 * host are spaced by the pacer (asserted on the fake clock, never on wall-clock time).
 */
import type { Fetcher } from '@betpromo/manifest';
import { emptyState } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import type { BrowserLauncher } from './browser-fetcher.ts';
import type { ResourceHealth } from './health.ts';
import { Pacer, REQUEST_SPACING_MS, fakeClock } from './pacer.ts';
import type { ScanTarget } from './scan.ts';
import { listFailureOf, scanCompetitor } from './scan.ts';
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
      { fetchers, parser: siteParser(ORIGIN, () => PROMOS), clock, parserVersion: 'test-1' },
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
      parserVersion: 'test-1',
    });
    // 2 lists + 2 item pages, all to one host.
    expect(pacer.log).toHaveLength(4);
    const gaps = pacer.log.slice(1).map((e, i) => e.at - (pacer.log[i]?.at ?? 0));
    expect(gaps.every((g) => g >= REQUEST_SPACING_MS)).toBe(true);
  });

  it('names the health rows the manifest no longer has, and keeps inactive-vertical lists', async () => {
    const clock = fakeClock(Date.UTC(2026, 10, 17, 2));
    const fetchers = new TierFetchers(memory, () => Promise.reject(new Error('no browser')));
    const row = (resource_id: string, state: ResourceHealth['state']): ResourceHealth => ({
      domain: '127.0.0.1',
      resource_id,
      state,
      manifest_learned_at: '2026-11-16T09:00:00.000Z',
      consecutive_failures: state === 'stale' ? 1 : 0,
    });
    const prior = [
      row('manifest', 'stale'),
      row('list:old', 'stale'),
      row('item:old', 'working'),
      { ...row('list:casino', 'needs_browser'), tier_override: 'browser' as const },
      row('list:sports', 'working'),
    ];
    const out = await scanCompetitor(
      { ...TARGET, active_verticals: ['sports'] },
      siteManifest(ORIGIN, PROMOS),
      emptyState('c1'),
      prior,
      { fetchers, parser: siteParser(ORIGIN, () => PROMOS), clock, parserVersion: 'test-1' },
    );
    expect(out.removed_health).toEqual(['item:old', 'list:old', 'manifest']);
  });

  it('a broken manifest removes no health row', async () => {
    const clock = fakeClock(Date.UTC(2026, 10, 17, 2));
    const fetchers = new TierFetchers(memory, () => Promise.reject(new Error('no browser')));
    const out = await scanCompetitor(TARGET, { broken: true }, emptyState('c1'), [], {
      fetchers,
      parser: siteParser(ORIGIN, () => PROMOS),
      clock,
      parserVersion: 'test-1',
    });
    expect(out.removed_health).toEqual([]);
  });
});

describe('listFailureOf (S10f §6.4: a plain reason class for a list that failed)', () => {
  it.each([
    [['endpoint: HTTP 451'], 'geo_refused'],
    [['endpoint: HTTP 403', 'browser: HTTP 403'], 'blocked'],
    [['endpoint: HTTP 429'], 'blocked'],
    [['endpoint: request failed: The operation was aborted due to timeout'], 'timeout'],
    [['browser: request failed: page.goto: Timeout 30000ms exceeded.'], 'timeout'],
    [['endpoint: no list at data.items'], 'layout_changed'],
    [['endpoint: list body is not JSON'], 'layout_changed'],
    [
      ['endpoint: no promotions found in the list', 'browser: no promotions found in the list'],
      'layout_changed',
    ],
    [['endpoint: HTTP 503', 'browser: HTTP 503'], 'other'],
    [['endpoint: page limit 2 reached'], 'other'],
    [['endpoint: HTTP 4510'], 'other'],
    [[], 'other'],
  ] as const)('%j is %s', (errors, expected) => {
    expect(listFailureOf(errors)).toBe(expected);
  });

  it('a refusal at one tier outranks what the next tier saw', () => {
    // The browser got a block page with no promotions: the site refused, the layout did not change.
    expect(listFailureOf(['endpoint: HTTP 403', 'browser: no promotions found in the list'])).toBe(
      'blocked',
    );
    expect(listFailureOf(['endpoint: HTTP 503', 'browser: HTTP 451'])).toBe('geo_refused');
  });
});

describe('scanCompetitor reading one page again (owner request 2026-12-03)', () => {
  const run = async (only: string) => {
    const clock = fakeClock(Date.UTC(2026, 11, 3, 2));
    const fetched: string[] = [];
    const counting: Fetcher = (req) => {
      fetched.push(new URL(req.url).pathname);
      return memory(req);
    };
    const fetchers = new TierFetchers(
      counting,
      () => Promise.reject(new Error('no browser')),
      new Pacer(clock),
    );
    const events: { kind: string; index?: number; failure?: string }[] = [];
    const out = await scanCompetitor(TARGET, siteManifest(ORIGIN, PROMOS), emptyState('c1'), [], {
      fetchers,
      parser: siteParser(ORIGIN, () => PROMOS),
      clock,
      parserVersion: 'test-1',
      only,
      onProgress: (e) => {
        events.push(e);
      },
    });
    return { ...out, fetched, events };
  };

  it('reads the lists and only that item page, keeps its number, and is incomplete', async () => {
    const { scan, report, fetched, events } = await run(`${ORIGIN}/promo/cash`);
    expect(fetched.filter((p) => p.startsWith('/promo/'))).toEqual(['/promo/cash']);
    expect(report.items_planned).toBe(2);
    expect(report.items_fetched).toBe(1);
    const started = events.filter((e) => e.kind === 'item_started');
    expect(started).toHaveLength(1);
    // The page keeps its place in the reading order, as the "Not read" line named it.
    expect(started[0]?.index).toBe(PROMOS.findIndex((p) => p.slug === 'cash') + 1);
    // Incomplete, so a stored promotion on a page not read now is never removed (decision 39).
    expect(scan.complete).toBe(false);
  });

  it('says so when the page is no longer in the lists', async () => {
    const { events, report } = await run(`${ORIGIN}/promo/gone`);
    expect(events.filter((e) => e.kind === 'item_started')).toHaveLength(0);
    expect(events.find((e) => e.kind === 'item_failed')?.failure).toBe('not_listed');
    expect(report.complete).toBe(false);
  });
});
