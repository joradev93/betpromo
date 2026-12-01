/**
 * M12: a model failure on an item page is a failed item, not an empty page. An empty page would
 * store a D11 key (so the page is never read again) and make the promotion look removed.
 */
import { applyScan, emptyState } from '@betpromo/identity';
import type { CompetitorState } from '@betpromo/identity';
import type { ModelClient } from '@betpromo/parser';
import { afterEach, describe, expect, it } from 'vitest';
import { playwrightLauncher } from './browser-fetcher.ts';
import { fetcherFor } from './egress.ts';
import { liveParser, parseReportBox } from './live-parser.ts';
import { Pacer, fakeClock } from './pacer.ts';
import type { ScanTarget } from './scan.ts';
import { scanCompetitor } from './scan.ts';
import type { TestSite } from './test/site.ts';
import { promo, startTestSite } from './test/site.ts';
import { TierFetchers } from './tiers.ts';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

const CASH = promo('cash', 'Casino Cashback', 'casino');
const target: ScanTarget = {
  competitor_id: 'c1',
  domain: '127.0.0.1',
  active_verticals: ['casino'],
  egress: { kind: 'direct' },
};
const failingClient: ModelClient = {
  complete: () => Promise.resolve({ ok: false, error: 'HTTP 529: overloaded' }),
};

async function scan(
  s: TestSite,
  state: CompetitorState,
  parser: Parameters<typeof scanCompetitor>[4]['parser'],
  parserVersion: string,
): Promise<Awaited<ReturnType<typeof scanCompetitor>>> {
  const clock = fakeClock(Date.UTC(2026, 10, 17, 2));
  const fetchers = new TierFetchers(
    fetcherFor({ kind: 'direct' }, { allowLocal: true }),
    playwrightLauncher({ allowLocal: true }),
    new Pacer(clock),
  );
  closers.push(() => fetchers.close());
  return scanCompetitor(target, s.manifest(), state, [], {
    fetchers,
    parser,
    clock,
    parserVersion,
  });
}

describe('liveParser, model failure', () => {
  it('a model failure on an item page fails that item and stores no D11 key', async () => {
    const s = await startTestSite([CASH]);
    closers.push(() => s.close());
    const out = await scan(
      s,
      emptyState('c1'),
      liveParser(target, { client: failingClient, capturedAt: '2026-11-17T02:00:00.000Z' }),
      'test-1',
    );
    expect(out.report.complete).toBe(false);
    expect(out.report.reasons.join('\n')).toContain('parser failed');
    expect(
      out.scan.pages.filter((p) => p.kind === 'item' && p.url === `${s.origin}/promo/cash`),
    ).toEqual([]);
  });

  it('a later complete scan does not remove a promotion whose page failed to parse', async () => {
    const s = await startTestSite([CASH]);
    closers.push(() => s.close());
    let n = 0;
    const newId = (): string => `p${String((n += 1))}`;
    const first = await scan(s, emptyState('c1'), s.parser, 'test-1');
    const state1 = applyScan(emptyState('c1'), first.scan, newId).state;
    expect(state1.promotions.map((p) => p.status)).toEqual(['active']);

    // A new parser version reads the unchanged page again; the model is down for it.
    const second = await scan(
      s,
      state1,
      liveParser(target, { client: failingClient, capturedAt: '2026-11-18T02:00:00.000Z' }),
      'test-2',
    );
    const state2 = applyScan(state1, second.scan, newId).state;
    expect(state2.promotions.map((p) => [p.name, p.status])).toEqual([
      ['Casino Cashback', 'active'],
    ]);

    // The failed read stored no D11 key: the next scan with a working parser reads the page again.
    s.parsed.length = 0;
    const third = await scan(s, state2, s.parser, 'test-2');
    expect(s.parsed).toEqual([`${s.origin}/promo/cash`]);
    expect(third.report.complete).toBe(true);
  });
});

describe('liveParser, parse report', () => {
  it('hands each page its parse report through onReport, also for a failed page', async () => {
    const reports: unknown[] = [];
    const parser = liveParser(target, {
      client: failingClient,
      capturedAt: '2026-11-17T02:00:00.000Z',
      onReport: (r) => reports.push(r),
    });
    await expect(
      parser({ url: 'https://c1.example/promo/cash', html: '<html><body>Cashback</body></html>' }),
    ).rejects.toThrow('HTTP 529: overloaded');
    expect(reports).toEqual([
      expect.objectContaining({ outOfScope: 0, failed: expect.stringContaining('HTTP 529') }),
    ]);
  });

  it('a report box gives each report once', () => {
    const box = parseReportBox();
    expect(box.take()).toBeUndefined();
    const report = {
      chunks: 1,
      repairs: 0,
      dropped: [],
      salvaged: [],
      notWritten: [],
      outOfScope: 2,
      usage: [],
    };
    box.onReport(report);
    expect(box.take()).toBe(report);
    expect(box.take()).toBeUndefined();
  });
});
