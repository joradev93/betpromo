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
      parserVersion: 'test-1',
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
        parserVersion: 'test-1',
      },
      '2026-11-18',
    );
    expect(again.runs).toEqual([]);
  });
});

describe('runNight and resource health', () => {
  let db2: { client: pg.Client; drop(): Promise<void> };
  beforeAll(async () => {
    db2 = await freshDatabase('betpromo_s08_night_health');
  });
  afterAll(async () => {
    await db2.drop();
  });

  it('a fixed manifest clears the stale manifest row of the night it was broken', async () => {
    site = await startTestSite([BOOST]);
    const s = site;
    await saveManifest(db2.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    await saveTarget(db2.client, {
      competitor_id: 'c1',
      domain: '127.0.0.1',
      active_verticals: ['sports'],
      egress: { kind: 'direct' },
    });
    const deps = {
      launcher: playwrightLauncher({ allowLocal: true }),
      fetcherOptions: { allowLocal: true },
      parserFor: () => s.parser,
      newId: () => 'p1',
      tzOffsetMinutes: 0,
      parserVersion: 'test-1',
    };
    await db2.client.query(
      `UPDATE site_manifests SET manifest = '{"broken": true}'::jsonb WHERE domain = '127.0.0.1'`,
    );
    const broken = await runNight(
      db2.client,
      { ...deps, clock: fakeClock(Date.UTC(2026, 10, 17, 0, 0)) },
      '2026-11-17',
    );
    expect(broken.runs[0]?.outcome).toBe('incomplete');
    expect(
      (await loadHealth(db2.client, '127.0.0.1')).map((h) => [h.resource_id, h.state]),
    ).toEqual([['manifest', 'stale']]);

    await saveManifest(db2.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    const fixed = await runNight(
      db2.client,
      { ...deps, clock: fakeClock(Date.UTC(2026, 10, 18, 0, 0)) },
      '2026-11-18',
    );
    expect(fixed.runs[0]?.outcome).toBe('complete');
    expect(
      (await loadHealth(db2.client, '127.0.0.1')).map((h) => [h.resource_id, h.state]),
    ).toEqual([
      ['item:sports', 'working'],
      ['list:sports', 'working'],
    ]);
  });
});

describe('runNight and the end of a scan', () => {
  let db3: { client: pg.Client; drop(): Promise<void> };
  beforeAll(async () => {
    db3 = await freshDatabase('betpromo_s08_night_tx');
    // The scan record of c1 cannot be written: the last write of c1's scan fails.
    await db3.client.query(`
      CREATE FUNCTION refuse_c1() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.competitor_id = 'c1' THEN RAISE EXCEPTION 'scan_runs refused for c1'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER refuse_c1 BEFORE INSERT ON scan_runs
        FOR EACH ROW EXECUTE FUNCTION refuse_c1();
    `);
  });
  afterAll(async () => {
    await db3.drop();
  });

  const count = async (sql: string): Promise<number> =>
    Number((await db3.client.query<{ n: string }>(sql)).rows[0]?.n ?? -1);

  it('a failed last write keeps nothing of that scan, and the next target is still saved', async () => {
    site = await startTestSite([BOOST]);
    const s = site;
    await saveManifest(db3.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    for (const id of ['c1', 'c2']) {
      await saveTarget(db3.client, {
        competitor_id: id,
        domain: '127.0.0.1',
        active_verticals: ['sports'],
        egress: { kind: 'direct' },
      });
    }
    let n = 0;
    const night = await runNight(
      db3.client,
      {
        clock: fakeClock(Date.UTC(2026, 10, 17, 0, 0)),
        launcher: playwrightLauncher({ allowLocal: true }),
        fetcherOptions: { allowLocal: true },
        parserFor: () => s.parser,
        newId: () => `p${String((n += 1))}`,
        tzOffsetMinutes: 0,
        parserVersion: 'test-1',
      },
      '2026-11-17',
    );
    expect(night.runs.map((r) => [r.competitor_id, r.outcome])).toEqual([
      ['c1', 'failed'],
      ['c2', 'complete'],
    ]);
    const c1 = night.runs[0];
    expect(c1?.outcome === 'failed' && c1.error).toMatch(/scan_runs refused for c1/);
    // Nothing of c1's scan was kept: no promotions, no pages, no scan record.
    expect(
      await count(`SELECT count(*) AS n FROM competitor_promotions WHERE competitor_id = 'c1'`),
    ).toBe(0);
    expect(
      await count(`SELECT count(*) AS n FROM competitor_pages WHERE competitor_id = 'c1'`),
    ).toBe(0);
    expect(await count(`SELECT count(*) AS n FROM scan_runs WHERE competitor_id = 'c1'`)).toBe(0);
    // The client was usable afterwards: c2 is saved whole.
    expect((await loadState(db3.client, 'c2')).promotions.map((p) => p.name)).toEqual([
      'Friday Boost',
    ]);
    expect(await count(`SELECT count(*) AS n FROM scan_runs WHERE competitor_id = 'c2'`)).toBe(1);
    const jobs = await db3.client.query<{ competitor_id: string; status: string }>(
      `SELECT competitor_id, status FROM scan_jobs ORDER BY competitor_id`,
    );
    expect(jobs.rows).toEqual([
      { competitor_id: 'c1', status: 'failed' },
      { competitor_id: 'c2', status: 'done' },
    ]);
  });

  it('a failed last write keeps no resource health of that scan', async () => {
    await db3.client.query(`DELETE FROM scan_targets WHERE competitor_id = 'c2'`);
    await db3.client.query(`DELETE FROM resource_health`);
    site = await startTestSite([BOOST]);
    const s = site;
    await saveManifest(db3.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    const night = await runNight(
      db3.client,
      {
        clock: fakeClock(Date.UTC(2026, 10, 18, 0, 0)),
        launcher: playwrightLauncher({ allowLocal: true }),
        fetcherOptions: { allowLocal: true },
        parserFor: () => s.parser,
        newId: () => 'q1',
        tzOffsetMinutes: 0,
        parserVersion: 'test-1',
      },
      '2026-11-18',
    );
    expect(night.runs.map((r) => r.outcome)).toEqual(['failed']);
    expect(await loadHealth(db3.client, '127.0.0.1')).toEqual([]);
  });
});
