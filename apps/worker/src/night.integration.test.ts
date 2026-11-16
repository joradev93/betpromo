/**
 * Phase S08, the night end to end against a local site and real Postgres: targets are queued over
 * the night window, each is scanned, the identity engine runs, state and health are stored, and
 * every scan is recorded. G7 threshold (confirmed 2026-11-16): a promotion added to the list page
 * appears in the following run.
 */
import { loadState } from '@betpromo/identity';
import { parseManifest, saveManifest } from '@betpromo/manifest';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { playwrightLauncher } from './browser-fetcher.ts';
import { loadHealth } from './health.ts';
import { runNight } from './night.ts';
import { fakeClock } from './pacer.ts';
import { saveTarget } from './targets.ts';
import { freshDatabase } from './test/db.ts';
import type { TestSite } from './test/site.ts';
import { promo, startTestSite } from './test/site.ts';

let db: { client: pg.Client; drop(): Promise<void> };
beforeAll(async () => {
  db = await freshDatabase('betpromo_s08_night');
});
afterAll(async () => {
  await db.drop();
});
let site: TestSite | undefined;
afterEach(async () => {
  await site?.close();
  site = undefined;
});

const BOOST = promo('boost', 'Friday Boost', 'sports');
const CASH = promo('cash', 'Casino Cashback', 'casino');
const ACCA = promo('acca', 'Acca Insurance', 'sports');

describe('runNight', () => {
  it('scans every target in its slot, records each run, and shows a new promotion the next night', async () => {
    site = await startTestSite([BOOST, CASH]);
    const s = site;
    await saveManifest(db.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    await saveTarget(db.client, {
      competitor_id: 'c1',
      domain: '127.0.0.1',
      active_verticals: ['sports', 'casino'],
      egress: { kind: 'direct' },
    });
    await saveTarget(db.client, {
      competitor_id: 'c2',
      domain: 'unlearned.test',
      active_verticals: ['sports'],
      egress: { kind: 'direct' },
    });
    let n = 0;
    const deps = {
      launcher: playwrightLauncher({ allowLocal: true }),
      fetcherOptions: { allowLocal: true },
      parserFor: () => s.parser,
      newId: () => `p${String((n += 1))}`,
      tzOffsetMinutes: 0,
    };

    const clock1 = fakeClock(Date.UTC(2026, 10, 17, 0, 0));
    const night1 = await runNight(db.client, { ...deps, clock: clock1 }, '2026-11-17');
    // Each job waited for its slot in the window: c1 at 02:00, c2 at 03:30.
    expect(clock1.now()).toBeGreaterThanOrEqual(Date.UTC(2026, 10, 17, 3, 30));
    expect(night1.runs.map((r) => [r.competitor_id, r.outcome])).toEqual([
      ['c1', 'complete'],
      ['c2', 'failed'],
    ]);
    expect(night1.runs[0]?.diffs.map((d) => d.kind)).toEqual(['new', 'new']);
    const failed = night1.runs[1];
    expect(failed?.outcome === 'failed' && failed.error).toMatch(
      /no site manifest for unlearned\.test/,
    );

    s.setPromos([BOOST, ACCA, CASH]);
    const night2 = await runNight(
      db.client,
      { ...deps, clock: fakeClock(Date.UTC(2026, 10, 18, 0, 0)) },
      '2026-11-18',
    );
    expect(night2.runs[0]?.outcome).toBe('complete');
    expect(night2.runs[0]?.diffs).toEqual([
      expect.objectContaining({ kind: 'new', name: 'Acca Insurance' }),
    ]);

    // Stored: identity state, resource health, one scan_runs row per scan, jobs per night.
    const state = await loadState(db.client, 'c1');
    expect(state.promotions.map((p) => p.name).sort()).toEqual([
      'Acca Insurance',
      'Casino Cashback',
      'Friday Boost',
    ]);
    expect((await loadHealth(db.client, '127.0.0.1')).map((h) => [h.resource_id, h.state])).toEqual(
      [
        ['item:casino', 'working'],
        ['item:sports', 'working'],
        ['list:casino', 'working'],
        ['list:sports', 'working'],
      ],
    );
    const runs = await db.client.query<{ night: string; complete: boolean; ai_calls: number }>(
      `SELECT to_char(night, 'YYYY-MM-DD') AS night, complete, (report->>'ai_calls')::int AS ai_calls
       FROM scan_runs WHERE competitor_id = 'c1' ORDER BY night`,
    );
    // The second night parsed only the new promotion's page (D11).
    expect(runs.rows).toEqual([
      { night: '2026-11-17', complete: true, ai_calls: 2 },
      { night: '2026-11-18', complete: true, ai_calls: 1 },
    ]);
    const jobs = await db.client.query<{ competitor_id: string; status: string }>(
      `SELECT competitor_id, status FROM scan_jobs WHERE night = '2026-11-18' ORDER BY competitor_id`,
    );
    expect(jobs.rows).toEqual([
      { competitor_id: 'c1', status: 'done' },
      { competitor_id: 'c2', status: 'failed' },
    ]);
  });

  it('running the same night again scans nothing twice', async () => {
    const again = await runNight(
      db.client,
      {
        clock: fakeClock(Date.UTC(2026, 10, 18, 6, 0)),
        launcher: playwrightLauncher({ allowLocal: true }),
        fetcherOptions: { allowLocal: true },
        parserFor: () => () => Promise.reject(new Error('must not parse')),
        newId: () => 'x',
        tzOffsetMinutes: 0,
      },
      '2026-11-18',
    );
    expect(again.runs).toEqual([]);
  });
});
