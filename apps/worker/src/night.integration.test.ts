/**
 * Phase S08, the night end to end against a local site and real Postgres: targets are queued over
 * the night window, each is scanned, the identity engine runs, state and health are stored, and
 * every scan is recorded. G7 threshold (confirmed 2026-11-16): a promotion added to the list page
 * appears in the following run.
 */
import { loadState } from '@betpromo/identity';
import { makePromotion } from '@betpromo/identity/test-support';
import { parseManifest, saveManifest } from '@betpromo/manifest';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { playwrightLauncher } from './browser-fetcher.ts';
import { loadHealth } from './health.ts';
import { runNight } from './night.ts';
import { scanAndStore } from './scan-store.ts';
import { fakeClock } from './pacer.ts';
import { saveTarget } from './targets.ts';
import { freshDatabase } from './test/db.ts';
import type { TestSite } from './test/site.ts';
import type { SitePromo } from './test/site.ts';
import { promo, startTestSite } from './test/site.ts';

let db: { client: pg.Client; connect(): Promise<pg.Client>; drop(): Promise<void> };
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

  it('a night job for a locked competitor fails with "a scan of this site is already running"', async () => {
    // A manual scan of c1 holds its lock in another session (S10f §6.5).
    const other = await db.connect();
    try {
      await other.query(`SELECT pg_advisory_lock(hashtext('scan:' || 'c1'))`);
      const night = await runNight(
        db.client,
        {
          clock: fakeClock(Date.UTC(2026, 10, 19, 0, 0)),
          launcher: playwrightLauncher({ allowLocal: true }),
          fetcherOptions: { allowLocal: true },
          parserFor: () => () => Promise.reject(new Error('must not parse')),
          newId: () => 'x',
          tzOffsetMinutes: 0,
          parserVersion: 'test-1',
        },
        '2026-11-19',
      );
      expect(night.runs.find((r) => r.competitor_id === 'c1')).toEqual({
        competitor_id: 'c1',
        outcome: 'failed',
        error: 'a scan of this site is already running',
        diffs: [],
      });
      const jobs = await db.client.query<{ status: string; error: string | null }>(
        `SELECT status, error FROM scan_jobs WHERE night = '2026-11-19' AND competitor_id = 'c1'`,
      );
      expect(jobs.rows).toEqual([
        { status: 'failed', error: 'a scan of this site is already running' },
      ]);
      const runs = await db.client.query(`SELECT 1 FROM scan_runs WHERE night = '2026-11-19'`);
      expect(runs.rows).toEqual([]);
    } finally {
      await other.end();
    }
  });
});

describe('scanAndStore, the store path the manual run shares (S10f §6.3 step 3)', () => {
  let db7: { client: pg.Client; connect(): Promise<pg.Client>; drop(): Promise<void> };
  beforeAll(async () => {
    db7 = await freshDatabase('betpromo_s10f_scan_store');
  });
  afterAll(async () => {
    await db7.drop();
  });

  const C1 = {
    competitor_id: 'c1',
    domain: '127.0.0.1',
    active_verticals: ['sports', 'casino'],
    egress: { kind: 'direct' },
  } as const;

  async function manualRun(): Promise<number> {
    const { rows } = await db7.client.query<{ id: string }>(
      `INSERT INTO manual_scans (status, created_at, limits)
       VALUES ('running', now(), '{"run_usd":5,"month_usd":10,"model_calls":150}') RETURNING id`,
    );
    return Number(rows[0]?.id);
  }

  it('stores a manual scan with its run id, and a halted scan removes nothing', async () => {
    site = await startTestSite([BOOST, CASH]);
    const s = site;
    await saveManifest(db7.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    let n = 0;
    const deps = {
      clock: fakeClock(Date.UTC(2026, 10, 30, 10, 0)),
      launcher: playwrightLauncher({ allowLocal: true }),
      fetcherOptions: { allowLocal: true },
      parser: s.parser,
      newId: () => `p${String((n += 1))}`,
      parserVersion: 'test-1',
    };
    const runId = await manualRun();
    const first = await scanAndStore(db7.client, deps, C1, {
      night: '2026-11-30',
      manualScanId: runId,
    });
    expect(first).toEqual(expect.objectContaining({ competitor_id: 'c1', outcome: 'complete' }));
    expect(first.diffs.map((d) => d.kind)).toEqual(['new', 'new']);

    const stopped = await scanAndStore(
      db7.client,
      { ...deps, halt: () => 'stopped_by_you' as const },
      C1,
      { night: '2026-11-30', manualScanId: runId },
    );
    expect(stopped).toEqual(
      expect.objectContaining({ outcome: 'incomplete', halted: 'stopped_by_you', diffs: [] }),
    );
    const state = await loadState(db7.client, 'c1');
    expect(state.promotions.map((p) => [p.name, p.status]).sort()).toEqual([
      ['Casino Cashback', 'active'],
      ['Friday Boost', 'active'],
    ]);
    const runs = await db7.client.query<{ manual_scan_id: string; complete: boolean }>(
      `SELECT manual_scan_id, complete FROM scan_runs ORDER BY id`,
    );
    expect(runs.rows).toEqual([
      { manual_scan_id: String(runId), complete: true },
      { manual_scan_id: String(runId), complete: false },
    ]);
    // No night job is touched by a manual scan.
    expect((await db7.client.query(`SELECT 1 FROM scan_jobs`)).rows).toEqual([]);
  });

  it('a busy lock refuses the scan before anything is read or stored', async () => {
    const other = await db7.connect();
    try {
      await other.query(`SELECT pg_advisory_lock(hashtext('scan:' || 'c1'))`);
      const before = await db7.client.query(`SELECT count(*)::int AS n FROM scan_runs`);
      await expect(
        scanAndStore(
          db7.client,
          {
            clock: fakeClock(Date.UTC(2026, 10, 30, 11, 0)),
            launcher: playwrightLauncher({ allowLocal: true }),
            fetcherOptions: { allowLocal: true },
            parser: () => Promise.reject(new Error('must not parse')),
            newId: () => 'x',
            parserVersion: 'test-1',
          },
          C1,
          { night: '2026-11-30' },
        ),
      ).rejects.toThrow('a scan of this site is already running');
      const after = await db7.client.query(`SELECT count(*)::int AS n FROM scan_runs`);
      expect(after.rows).toEqual(before.rows);
    } finally {
      await other.end();
    }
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

describe('runNight and the change log', () => {
  let db4: { client: pg.Client; drop(): Promise<void> };
  beforeAll(async () => {
    db4 = await freshDatabase('betpromo_s10b_night_changes');
  });
  afterAll(async () => {
    await db4.drop();
  });

  let n = 0;
  const night = async (s: TestSite, day: number): Promise<void> => {
    await runNight(
      db4.client,
      {
        clock: fakeClock(Date.UTC(2026, 10, day, 0, 0)),
        launcher: playwrightLauncher({ allowLocal: true }),
        fetcherOptions: { allowLocal: true },
        parserFor: () => s.parser,
        newId: () => `n${String((n += 1))}`,
        tzOffsetMinutes: 0,
        parserVersion: 'test-1',
      },
      `2026-11-${String(day)}`,
    );
  };
  const changes = async (): Promise<
    { night: string; name: string; promotion_id: string; kind: string; scan_run_id: number }[]
  > =>
    (
      await db4.client.query(
        `SELECT to_char(night, 'YYYY-MM-DD') AS night, name, promotion_id,
                diff->>'kind' AS kind, scan_run_id::int AS scan_run_id
         FROM promotion_changes ORDER BY id`,
      )
    ).rows;

  it('writes no change on the first night, and the changes of the second night', async () => {
    site = await startTestSite([BOOST, CASH]);
    const s = site;
    await saveManifest(db4.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    await saveTarget(db4.client, {
      competitor_id: 'c1',
      domain: '127.0.0.1',
      active_verticals: ['sports', 'casino'],
      egress: { kind: 'direct' },
    });
    await night(s, 17);
    expect(await changes()).toEqual([]);
    const first = await db4.client.query<{ verticals: unknown }>(
      `SELECT report->'verticals' AS verticals FROM scan_runs WHERE night = '2026-11-17'`,
    );
    expect(first.rows[0]?.verticals).toEqual({ by_vertical: { sports: 1, casino: 1 }, unknown: 0 });

    s.setPromos([BOOST, ACCA, CASH]);
    await night(s, 18);
    const run = await db4.client.query<{ id: number }>(
      `SELECT id::int AS id FROM scan_runs WHERE night = '2026-11-18'`,
    );
    const rows = await changes();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      night: '2026-11-18',
      name: 'Acca Insurance',
      kind: 'new',
      scan_run_id: run.rows[0]?.id,
    });
  });

  it('keeps the name of a changed promotion after it is removed', async () => {
    const s = (site = await startTestSite([BOOST, CASH]));
    await saveManifest(db4.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    const before = (await changes()).length;
    const changed: SitePromo = {
      ...BOOST,
      promotion: makePromotion({
        name: 'Friday Boost',
        description: 'Friday Boost: full terms on this page.',
        components: [
          { vertical: 'sports', answers: { effect: 'better_odds', attaches_to: 'selection' } },
        ],
        fields: { min_deposit: 20 },
      }),
    };
    s.setPromos([changed, CASH]);
    await night(s, 19);
    // An empty sports list would make the scan incomplete, so ACCA stays listed.
    s.setPromos([ACCA, CASH]);
    await night(s, 20);
    await night(s, 21);
    const rows = (await changes()).slice(before);
    expect(rows.map((r) => [r.night, r.name, r.kind])).toEqual([
      ['2026-11-19', 'Friday Boost', 'changed'],
      ['2026-11-21', 'Friday Boost', 'expired'],
    ]);
  });
});

describe('runNight and a provisional match', () => {
  let db6: { client: pg.Client; drop(): Promise<void> };
  beforeAll(async () => {
    db6 = await freshDatabase('betpromo_s10b_night_provisional');
  });
  afterAll(async () => {
    await db6.drop();
  });

  it('stores the provisional match with its change as { signature, score }', async () => {
    const s = (site = await startTestSite([BOOST, CASH]));
    await saveManifest(db6.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    await saveTarget(db6.client, {
      competitor_id: 'c1',
      domain: '127.0.0.1',
      active_verticals: ['sports', 'casino'],
      egress: { kind: 'direct' },
    });
    let n = 0;
    const night = (day: number): ReturnType<typeof runNight> =>
      runNight(
        db6.client,
        {
          clock: fakeClock(Date.UTC(2026, 10, day, 0, 0)),
          launcher: playwrightLauncher({ allowLocal: true }),
          fetcherOptions: { allowLocal: true },
          parserFor: () => s.parser,
          newId: () => `p${String((n += 1))}`,
          tzOffsetMinutes: 0,
          parserVersion: 'test-1',
        },
        `2026-11-${String(day)}`,
      );
    await night(17);
    // Renamed and moved: no anchor and no name carries over, only the text matches.
    const renamed: SitePromo = {
      slug: 'weekly-cashback',
      title: 'Weekly Slot Rebate',
      vertical: 'casino',
      promotion: makePromotion({
        name: 'Weekly Slot Rebate',
        description: 'Casino Cashback: full terms on this page.',
        components: [{ vertical: 'casino', answers: { effect: 'share_back' } }],
      }),
    };
    s.setPromos([BOOST, renamed]);
    await night(18);
    const { rows } = await db6.client.query<{ kind: string; provisional: unknown }>(
      `SELECT diff->>'kind' AS kind, provisional FROM promotion_changes ORDER BY id`,
    );
    const marked = rows.filter((r) => r.provisional !== null);
    expect(marked).toHaveLength(1);
    expect(marked[0]?.provisional).toEqual({
      signature: expect.any(String) as unknown,
      score: expect.any(Number) as unknown,
    });
    expect(Object.keys(marked[0]?.provisional ?? {}).sort()).toEqual(['score', 'signature']);
    const state = await loadState(db6.client, 'c1');
    const open = state.promotions.filter((r) => r.provisional !== undefined);
    expect(open).toHaveLength(1);
    // The stored change names the question the record holds open.
    expect((marked[0]?.provisional as { signature: string }).signature).toBe(
      open[0]?.provisional?.signature,
    );
  });
});

describe('runNight and a failed end of a scan with changes', () => {
  let db5: { client: pg.Client; drop(): Promise<void> };
  beforeAll(async () => {
    db5 = await freshDatabase('betpromo_s10b_night_changes_tx');
  });
  afterAll(async () => {
    await db5.drop();
  });

  it('keeps no change row when the job cannot be finished', async () => {
    site = await startTestSite([BOOST]);
    const s = site;
    await saveManifest(db5.client, parseManifest(s.manifest()), '2026-11-16T09:00:00.000Z');
    await saveTarget(db5.client, {
      competitor_id: 'c1',
      domain: '127.0.0.1',
      active_verticals: ['sports'],
      egress: { kind: 'direct' },
    });
    const run = (day: number, id: string): ReturnType<typeof runNight> =>
      runNight(
        db5.client,
        {
          clock: fakeClock(Date.UTC(2026, 10, day, 0, 0)),
          launcher: playwrightLauncher({ allowLocal: true }),
          fetcherOptions: { allowLocal: true },
          parserFor: () => s.parser,
          newId: () => id,
          tzOffsetMinutes: 0,
          parserVersion: 'test-1',
        },
        `2026-11-${String(day)}`,
      );
    await run(17, 'a1');
    // The second night has a change, then finishJob cannot update the job.
    s.setPromos([BOOST, ACCA]);
    await db5.client.query(`
      CREATE FUNCTION refuse_done() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.status = 'done' THEN RAISE EXCEPTION 'job refused'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER refuse_done BEFORE UPDATE ON scan_jobs
        FOR EACH ROW EXECUTE FUNCTION refuse_done();
    `);
    const out = await run(18, 'a2');
    expect(out.runs.map((r) => r.outcome)).toEqual(['failed']);
    const { rows } = await db5.client.query<{ n: string }>(
      'SELECT count(*) AS n FROM promotion_changes',
    );
    expect(rows[0]?.n).toBe('0');
  });
});
