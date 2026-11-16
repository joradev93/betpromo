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
import type { ScanTarget } from './scan.ts';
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
  opts: { manifest?: unknown; target?: ScanTarget } = {},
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
    expect(lists[0]?.observations).toEqual([
      { kind: 'listed', listed: { name: 'Friday Boost', url: `${s.origin}/promo/boost` } },
      { kind: 'listed', listed: { name: 'Acca Insurance', url: `${s.origin}/promo/acca` } },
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
});
