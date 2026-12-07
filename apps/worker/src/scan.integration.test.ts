/**
 * Phase S08, "Tests owed", against a local site on 127.0.0.1 with real HTTP (and real Chromium
 * where a resource needs the browser). The identity engine is the real S04 one.
 */
import type { Scan } from '@betpromo/identity';
import { applyScan, emptyState } from '@betpromo/identity';
import type { CompetitorState, ScanResult } from '@betpromo/identity';
import { afterEach, describe, expect, it } from 'vitest';
import { playwrightLauncher } from './browser-fetcher.ts';
import { fetcherFor } from './egress.ts';
import type { ResourceHealth } from './health.ts';
import { Pacer, fakeClock } from './pacer.ts';
import { parseReportBox } from './live-parser.ts';
import { ScanHalted } from './manual/budget.ts';
import type { HaltReason } from './manual/budget.ts';
import type { ScanDeps, ScanEvent, ScanTarget } from './scan.ts';
import { scanCompetitor } from './scan.ts';
import type { SitePromo, TestSite } from './test/site.ts';
import { promo, startTestSite } from './test/site.ts';
import { TierFetchers } from './tiers.ts';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

const BOOST = promo('boost', 'Friday Boost', 'sports');
const ACCA = promo('acca', 'Acca Insurance', 'sports');
const CASH = promo('cash', 'Casino Cashback', 'casino');

const target = (active: ScanTarget['active_verticals'] = ['sports', 'casino']): ScanTarget => ({
  competitor_id: 'c1',
  domain: '127.0.0.1',
  active_verticals: active,
  egress: { kind: 'direct' },
});

async function site(promos: readonly SitePromo[]): Promise<TestSite> {
  const s = await startTestSite(promos);
  closers.push(() => s.close());
  return s;
}

let ids = 0;
const newId = (): string => `p${String((ids += 1))}`;

async function scanOnce(
  s: TestSite,
  state: CompetitorState,
  health: readonly ResourceHealth[] = [],
  opts: {
    manifest?: unknown;
    target?: ScanTarget;
    parserVersion?: string;
    deps?: Partial<Pick<ScanDeps, 'parser' | 'onProgress' | 'halt' | 'takeReport'>>;
  } = {},
): Promise<{
  scan: Scan;
  result: ScanResult;
  health: ResourceHealth[];
  report: Awaited<ReturnType<typeof scanCompetitor>>['report'];
}> {
  const clock = fakeClock(Date.UTC(2026, 10, 17, 2));
  const fetchers = new TierFetchers(
    fetcherFor({ kind: 'direct' }, { allowLocal: true }),
    playwrightLauncher({ allowLocal: true }),
    new Pacer(clock),
  );
  closers.push(() => fetchers.close());
  const out = await scanCompetitor(
    opts.target ?? target(),
    opts.manifest ?? s.manifest(),
    state,
    health,
    {
      fetchers,
      parser: s.parser,
      clock,
      parserVersion: opts.parserVersion ?? 'test-1',
      ...opts.deps,
    },
  );
  return { ...out, result: applyScan(state, out.scan, newId) };
}

const removals = (r: ScanResult): number =>
  r.diffs.filter((d) => d.kind === 'expired').length +
  r.state.promotions.filter((p) => p.status === 'pending_removal').length;

describe('one competitor scan', () => {
  it('follows every listed promotion to its own page and takes logic only from there', async () => {
    const s = await site([BOOST, ACCA, CASH]);
    const { scan } = await scanOnce(s, emptyState('c1'));
    expect(scan.complete).toBe(true);
    const lists = scan.pages.filter((p) => p.kind === 'list');
    const items = scan.pages.filter((p) => p.kind === 'item');
    expect(lists.map((p) => p.url)).toEqual([
      `${s.origin}/promotions/sports`,
      `${s.origin}/promotions/casino`,
    ]);
    for (const l of lists) expect(l.observations?.every((o) => o.kind === 'listed')).toBe(true);
    // A card carries the product its list files it under: here the sports tab.
    expect(lists[0]?.observations).toEqual([
      {
        kind: 'listed',
        listed: { name: 'Friday Boost', url: `${s.origin}/promo/boost`, vertical: 'sports' },
      },
      {
        kind: 'listed',
        listed: { name: 'Acca Insurance', url: `${s.origin}/promo/acca`, vertical: 'sports' },
      },
    ]);
    expect(items.map((p) => [p.url, p.observations])).toEqual([
      [`${s.origin}/promo/boost`, [{ kind: 'parsed', promotion: BOOST.promotion }]],
      [`${s.origin}/promo/acca`, [{ kind: 'parsed', promotion: ACCA.promotion }]],
      [`${s.origin}/promo/cash`, [{ kind: 'parsed', promotion: CASH.promotion }]],
    ]);
    // The parser never saw a list page.
    expect(s.parsed).toEqual(items.map((p) => p.url));
  });

  it('an item page that fails does not change its promotion logic; the scan is incomplete', async () => {
    const s = await site([BOOST, CASH]);
    const first = await scanOnce(s, emptyState('c1'));
    // The page now states other logic, but it fails to load tonight.
    const changed = promo('boost', 'Friday Boost', 'casino');
    s.setPromos([{ ...BOOST, promotion: changed.promotion }, CASH]);
    s.failItem('boost');
    const second = await scanOnce(s, first.result.state, first.health);
    expect(second.scan.complete).toBe(false);
    expect(second.report.reasons.some((r) => r.includes('/promo/boost'))).toBe(true);
    expect(second.scan.pages.some((p) => p.url === `${s.origin}/promo/boost`)).toBe(false);
    expect(second.result.diffs).toEqual([]);
    const record = second.result.state.promotions.find((p) => p.name === 'Friday Boost');
    expect(record?.promotion).toEqual(BOOST.promotion);
    expect(second.health.find((h) => h.resource_id === 'item:sports')?.state).toBe('stale');
  });

  it('an item page redirected to a list failed to load: not parsed, the scan is incomplete', async () => {
    const s = await site([BOOST, CASH]);
    const first = await scanOnce(s, emptyState('c1'));
    expect(first.scan.complete).toBe(true);
    s.parsed.length = 0;
    s.redirectItem('cash', '/promotions/casino');
    const second = await scanOnce(s, first.result.state, first.health);
    expect(second.scan.complete).toBe(false);
    expect(
      second.report.reasons.some((r) => r.includes('/promo/cash') && r.includes('redirected to')),
    ).toBe(true);
    expect(s.parsed).not.toContain(`${s.origin}/promo/cash`);
    expect(second.scan.pages.some((p) => p.url === `${s.origin}/promo/cash`)).toBe(false);
    expect(removals(second.result)).toBe(0);
    expect(second.report.browser_launches).toBe(0);
  });

  it('an item page redirected to a page that fails is refused without a browser (final review 10)', async () => {
    const s = await site([BOOST, CASH]);
    const first = await scanOnce(s, emptyState('c1'));
    // `/promo` is a parent path of `/promo/cash`, and it is not served (404).
    s.redirectItem('cash', '/promo');
    const second = await scanOnce(s, first.result.state, first.health);
    expect(second.scan.complete).toBe(false);
    expect(
      second.report.reasons.some((r) => r.includes('/promo/cash') && r.includes('redirected to')),
    ).toBe(true);
    expect(second.report.browser_launches).toBe(0);
  });

  it('one failed list does not fail the scan, and an incomplete scan removes nothing', async () => {
    const s = await site([BOOST, CASH]);
    const first = await scanOnce(s, emptyState('c1'));
    s.failList('casino');
    const second = await scanOnce(s, first.result.state, first.health);
    expect(second.scan.complete).toBe(false);
    expect(second.scan.pages.map((p) => p.url)).toEqual([
      `${s.origin}/promotions/sports`,
      `${s.origin}/promo/boost`,
    ]);
    expect(removals(second.result)).toBe(0);
    expect(second.health.find((h) => h.resource_id === 'list:casino')).toEqual(
      expect.objectContaining({ state: 'stale', last_error: expect.stringContaining('503') }),
    );
    expect(second.health.find((h) => h.resource_id === 'list:sports')?.state).toBe('working');
  });

  it('a broken manifest marks the resources stale and removes nothing', async () => {
    const s = await site([BOOST, CASH]);
    const first = await scanOnce(s, emptyState('c1'));
    const second = await scanOnce(s, first.result.state, first.health, {
      manifest: s.manifest({ listTier: 'warp' }),
    });
    expect(second.scan.complete).toBe(false);
    expect(second.scan.pages).toEqual([]);
    expect(second.report.reasons[0]).toMatch(/^manifest invalid: .*lists\.0\.tier/);
    expect(second.health.length).toBeGreaterThan(0);
    expect(second.health.every((h) => h.state === 'stale')).toBe(true);
    expect(removals(second.result)).toBe(0);
  });

  it('a broken manifest on the first scan still raises the re-reconnaissance prompt', async () => {
    const s = await site([BOOST]);
    const { health, scan } = await scanOnce(s, emptyState('c1'), [], { manifest: { version: 1 } });
    expect(scan.complete).toBe(false);
    expect(health).toEqual([
      expect.objectContaining({ domain: '127.0.0.1', resource_id: 'manifest', state: 'stale' }),
    ]);
  });

  it('never fetches an inactive vertical', async () => {
    const s = await site([BOOST, CASH]);
    const { scan } = await scanOnce(s, emptyState('c1'), [], { target: target(['sports']) });
    expect(scan.complete).toBe(true);
    expect(s.requests.map((r) => r.path)).toEqual(['/api/sports', '/promo/boost']);
  });

  it('a promotion shown by two lists is fetched once', async () => {
    const both: SitePromo = {
      ...promo('welcome', 'Welcome Pack', 'sports'),
      lists: ['sports', 'casino'],
    };
    const s = await site([both]);
    const { scan, result } = await scanOnce(s, emptyState('c1'));
    expect(s.requests.filter((r) => r.path === '/promo/welcome')).toHaveLength(1);
    expect(scan.pages.filter((p) => p.kind === 'item')).toHaveLength(1);
    // One promotion, not one per list (final review C1).
    expect(result.state.promotions.map((p) => p.name)).toEqual(['Welcome Pack']);
    expect(result.diffs).toEqual([expect.objectContaining({ kind: 'new', name: 'Welcome Pack' })]);
  });

  it('an unchanged site is read again without one AI call (D11)', async () => {
    const s = await site([BOOST, ACCA, CASH]);
    const first = await scanOnce(s, emptyState('c1'));
    expect(first.report.ai_calls).toBe(3);
    const second = await scanOnce(s, first.result.state, first.health);
    expect(second.report.ai_calls).toBe(0);
    expect(second.report.ai_skipped).toBe(3);
    expect(second.scan.complete).toBe(true);
    expect(second.result.diffs).toEqual([]);
  });

  it('an unchanged page is parsed again when a vertical is switched on', async () => {
    const s = await site([BOOST]);
    const first = await scanOnce(s, emptyState('c1'), [], { target: target(['sports']) });
    expect(first.report.ai_calls).toBe(1);
    const same = await scanOnce(s, first.result.state, first.health, {
      target: target(['sports']),
    });
    expect(same.report.ai_calls).toBe(0);
    const wider = await scanOnce(s, same.result.state, same.health, {
      target: target(['sports', 'live_casino']),
    });
    expect(wider.report.ai_calls).toBe(1);
    expect(wider.report.ai_skipped).toBe(0);
  });

  it('an unchanged page is parsed again when the parser changed', async () => {
    const s = await site([BOOST]);
    const opts = { target: target(['sports']) };
    const first = await scanOnce(s, emptyState('c1'), [], opts);
    const next = await scanOnce(s, first.result.state, first.health, {
      ...opts,
      parserVersion: 'test-2',
    });
    expect(next.report.ai_calls).toBe(1);
    expect(next.report.ai_skipped).toBe(0);
  });

  it('a list endpoint that starts refusing plain HTTP is read by the browser and marked', async () => {
    const s = await site([BOOST]);
    s.browserOnlySportsList();
    const { scan, health, report } = await scanOnce(s, emptyState('c1'), [], {
      target: target(['sports']),
    });
    expect(scan.complete).toBe(true);
    expect(health.find((h) => h.resource_id === 'list:sports')).toEqual(
      expect.objectContaining({ state: 'needs_browser', tier_override: 'browser' }),
    );
    expect(report.resources.find((r) => r.resource_id === 'list:sports')?.outcome).toEqual({
      ok: true,
      tier: 'browser',
      demoted: true,
    });
    expect(report.browser_launches).toBe(1);
  });

  it('a list stopped by its own page limit is not retried in a browser', async () => {
    const s = await site([BOOST]);
    const manifest = s.manifest() as { lists: Record<string, unknown>[] };
    const sports = manifest.lists[0] ?? {};
    // The site ignores the page number and always shows a full list: the paging never ends.
    sports['paging'] = {
      in: 'json_body',
      param: 'page',
      first: 1,
      end: { empty_list: true },
      max_pages: 2,
    };
    const { scan, health, report } = await scanOnce(s, emptyState('c1'), [], {
      manifest,
      target: target(['sports']),
    });
    expect(scan.complete).toBe(false);
    expect(report.reasons.some((r) => r.includes('page limit 2 reached'))).toBe(true);
    expect(report.browser_launches).toBe(0);
    const h = health.find((x) => x.resource_id === 'list:sports');
    expect(h?.state).toBe('stale');
    expect(h?.tier_override).toBeUndefined();
  });
});

const SLOTS = promo('slots', 'Slots Rebate', 'casino');
const casinoOnly = (): ScanTarget => target(['casino']);

/** A report as S03 gives it, with `outOfScope` promotions left out (rule 8). */
const reportWith = (
  outOfScope: number,
): Parameters<ReturnType<typeof parseReportBox>['onReport']>[0] => ({
  chunks: 1,
  repairs: 0,
  dropped: [],
  salvaged: [],
  notWritten: [],
  outOfScope,
  usage: [],
});

describe('scan progress events (S10f §6.4)', () => {
  it('emits list_read, item_started and item_parsed in order', async () => {
    const s = await site([CASH, SLOTS]);
    const box = parseReportBox();
    const events: ScanEvent[] = [];
    await scanOnce(s, emptyState('c1'), [], {
      target: casinoOnly(),
      deps: {
        // The recorded parser, reporting one promotion of another product on the cashback page.
        parser: async (page) => {
          const out = await s.parser(page);
          box.onReport(reportWith(page.url.endsWith('/promo/cash') ? 1 : 0));
          return out;
        },
        takeReport: box.take,
        onProgress: (e) => {
          events.push(e);
        },
      },
    });
    expect(events).toEqual([
      { kind: 'list_read', listId: 'casino', count: 2, inProducts: 2, unmarked: 0 },
      { kind: 'item_started', index: 1, total: 2, name: 'Casino Cashback' },
      { kind: 'item_parsed', index: 1, kept: 1, outOfScope: 1 },
      { kind: 'item_started', index: 2, total: 2, name: 'Slots Rebate' },
      { kind: 'item_parsed', index: 2, kept: 1, outOfScope: 0 },
    ]);
  });

  it('item_parsed carries no outOfScope count when the parser gave no report (rule 6)', async () => {
    const s = await site([CASH]);
    const events: ScanEvent[] = [];
    await scanOnce(s, emptyState('c1'), [], {
      target: casinoOnly(),
      deps: { onProgress: (e) => void events.push(e) },
    });
    expect(events.find((e) => e.kind === 'item_parsed')).toEqual({
      kind: 'item_parsed',
      index: 1,
      kept: 1,
    });
  });

  it('an unchanged page emits item_unchanged and makes no parser call', async () => {
    const s = await site([CASH, SLOTS]);
    const first = await scanOnce(s, emptyState('c1'), [], { target: casinoOnly() });
    s.parsed.length = 0;
    const events: ScanEvent[] = [];
    const second = await scanOnce(s, first.result.state, first.health, {
      target: casinoOnly(),
      deps: { onProgress: (e) => void events.push(e) },
    });
    expect(second.scan.complete).toBe(true);
    expect(s.parsed).toEqual([]);
    expect(events).toEqual([
      { kind: 'list_read', listId: 'casino', count: 2, inProducts: 2, unmarked: 0 },
      { kind: 'item_started', index: 1, total: 2, name: 'Casino Cashback' },
      { kind: 'item_unchanged', index: 1 },
      { kind: 'item_started', index: 2, total: 2, name: 'Slots Rebate' },
      { kind: 'item_unchanged', index: 2 },
    ]);
  });

  it('a list that fails emits list_failed with its class', async () => {
    const s = await site([BOOST, CASH]);
    s.failList('casino');
    const events: ScanEvent[] = [];
    await scanOnce(s, emptyState('c1'), [], {
      deps: { onProgress: (e) => void events.push(e) },
    });
    expect(events.filter((e) => e.kind.startsWith('list_'))).toEqual([
      { kind: 'list_read', listId: 'sports', count: 1, inProducts: 1, unmarked: 0 },
      { kind: 'list_failed', listId: 'casino', failure: 'other' },
    ]);
  });

  it('failed item pages emit item_failed with their class', async () => {
    const BONUS = promo('bonus', 'Reload Bonus', 'casino');
    const s = await site([CASH, SLOTS, BONUS]);
    s.failItem('cash');
    s.redirectItem('slots', '/promotions/casino');
    const events: ScanEvent[] = [];
    const out = await scanOnce(s, emptyState('c1'), [], {
      target: casinoOnly(),
      deps: {
        parser: () => Promise.reject(new Error('the model failed')),
        onProgress: (e) => void events.push(e),
      },
    });
    expect(out.scan.complete).toBe(false);
    const failed = events.filter((e) => e.kind === 'item_failed');
    // Each names the page that was not read; `detail` is checked on its own below.
    expect(failed.map((e) => ({ ...e, detail: undefined }))).toEqual([
      { kind: 'item_failed', index: 1, failure: 'unreadable', url: `${s.origin}/promo/cash` },
      { kind: 'item_failed', index: 2, failure: 'redirected', url: `${s.origin}/promo/slots` },
      { kind: 'item_failed', index: 3, failure: 'parse_failed', url: `${s.origin}/promo/bonus` },
    ]);
    // Each carries its reason for the worker's diagnosis, page URL first.
    expect(failed.map((e) => e.detail)).toEqual([
      expect.stringMatching(/\/promo\/cash: /),
      expect.stringMatching(/\/promo\/slots: .*redirected to /),
      expect.stringMatching(/\/promo\/bonus: parser failed: the model failed$/),
    ]);
  });

  it('a page with one agreed and one unsure promotion also fails as not_sure: never stored without it', async () => {
    const s = await site([CASH]);
    const box = parseReportBox();
    const events: ScanEvent[] = [];
    const out = await scanOnce(s, emptyState('c1'), [], {
      target: casinoOnly(),
      deps: {
        parser: async (page) => {
          const agreed = await s.parser(page);
          box.onReport({ ...reportWith(0), unsure: ['Second offer'] });
          return agreed;
        },
        takeReport: box.take,
        onProgress: (e) => void events.push(e),
      },
    });
    expect(out.scan.complete).toBe(false);
    expect(out.scan.pages.some((p) => p.kind === 'item')).toBe(false);
    expect(events.find((e) => e.kind === 'item_failed')).toMatchObject({ failure: 'not_sure' });
  });

  it('a page whose promotions the two readings disagreed on fails as not_sure and is read again next scan', async () => {
    const s = await site([CASH]);
    const box = parseReportBox();
    const events: ScanEvent[] = [];
    const unsureParser: ScanDeps['parser'] = () => {
      box.onReport({ ...reportWith(0), unsure: ['Casino Cashback'] });
      return Promise.resolve([]);
    };
    const first = await scanOnce(s, emptyState('c1'), [], {
      target: casinoOnly(),
      deps: { parser: unsureParser, takeReport: box.take, onProgress: (e) => void events.push(e) },
    });
    expect(first.scan.complete).toBe(false);
    expect(events.find((e) => e.kind === 'item_failed')).toEqual({
      kind: 'item_failed',
      index: 1,
      failure: 'not_sure',
      url: `${s.origin}/promo/cash`,
      detail: expect.stringMatching(
        /\/promo\/cash: the two readings disagreed on Casino Cashback$/,
      ),
    });
    // No D11 key was stored, so the same unchanged page is parsed again.
    let parsed = 0;
    await scanOnce(s, first.result.state, [], {
      target: casinoOnly(),
      deps: {
        parser: (page) => {
          parsed += 1;
          return s.parser(page);
        },
      },
    });
    expect(parsed).toBe(1);
  });
});

describe('halting a scan (S10f §6.5, decision 39)', () => {
  const itemPaths = (s: TestSite): string[] =>
    s.requests.map((r) => r.path).filter((p) => p.startsWith('/promo/'));

  it('halt before the second item stops fetching and leaves the scan incomplete', async () => {
    const s = await site([CASH, SLOTS]);
    const first = await scanOnce(s, emptyState('c1'), [], { target: casinoOnly() });
    s.requests.length = 0;
    let done = 0;
    const events: ScanEvent[] = [];
    const second = await scanOnce(s, first.result.state, first.health, {
      target: casinoOnly(),
      deps: {
        onProgress: (e) => {
          events.push(e);
          if (e.kind === 'item_unchanged' || e.kind === 'item_parsed') done += 1;
        },
        halt: (): HaltReason | undefined => (done >= 1 ? 'stopped_by_you' : undefined),
      },
    });
    expect(itemPaths(s)).toEqual(['/promo/cash']);
    expect(second.report.halted).toBe('stopped_by_you');
    expect(second.report.complete).toBe(false);
    expect(second.scan.complete).toBe(false);
    expect(second.report.reasons).toContain('halted: stopped_by_you');
    // What was read stays read.
    expect(second.scan.pages.map((p) => p.url)).toEqual([
      `${s.origin}/promotions/casino`,
      `${s.origin}/promo/cash`,
    ]);
    expect(events.at(-1)).toEqual({ kind: 'halted', reason: 'stopped_by_you' });
    expect(events.some((e) => e.kind === 'item_started' && e.index === 2)).toBe(false);
    // An incomplete scan removes nothing (decision 39).
    expect(removals(second.result)).toBe(0);
    expect(second.result.state.promotions.map((p) => [p.name, p.status])).toEqual([
      ['Casino Cashback', 'active'],
      ['Slots Rebate', 'active'],
    ]);
  });

  it('halt before the first list fetches nothing', async () => {
    const s = await site([CASH]);
    const out = await scanOnce(s, emptyState('c1'), [], {
      target: casinoOnly(),
      deps: { halt: () => 'month_limit' },
    });
    expect(s.requests).toEqual([]);
    expect(out.report.halted).toBe('month_limit');
    expect(out.report.reasons).toEqual(['halted: month_limit']);
    expect(out.scan.pages).toEqual([]);
  });

  it('a ScanHalted from the parser ends the scan with its reason', async () => {
    const s = await site([CASH, SLOTS]);
    const events: ScanEvent[] = [];
    const out = await scanOnce(s, emptyState('c1'), [], {
      target: casinoOnly(),
      deps: {
        parser: () => Promise.reject(new ScanHalted('run_limit')),
        onProgress: (e) => void events.push(e),
      },
    });
    expect(out.report.halted).toBe('run_limit');
    expect(out.report.complete).toBe(false);
    // Not an item failure: the page was not read, the run was stopped.
    expect(out.report.reasons).toEqual(['halted: run_limit']);
    expect(events.some((e) => e.kind === 'item_failed')).toBe(false);
    expect(events.at(-1)).toEqual({ kind: 'halted', reason: 'run_limit' });
    expect(itemPaths(s)).toEqual(['/promo/cash']);
    expect(out.scan.pages.map((p) => p.url)).toEqual([`${s.origin}/promotions/casino`]);
  });
});
