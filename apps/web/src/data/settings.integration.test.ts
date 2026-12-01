import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRun } from '../../../worker/src/manual/store.ts';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { saveTarget } from '../../../worker/src/targets.ts';
import { countUnlearnedCompetitors, loadCapture } from './capture.ts';
import {
  addCompetitor,
  loadCompetitorRemovals,
  loadRescanNotice,
  removeCompetitor,
  saveProducts,
} from './settings.ts';

let client: pg.Client;
let connect: () => Promise<pg.Client>;
let drop: () => Promise<void>;
const now = new Date('2026-12-01T10:00:00Z');
const later = new Date('2026-12-01T11:00:00Z');

beforeAll(async () => {
  ({ client, connect, drop } = await freshDatabase('betpromo_s10c_settings'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query(
    'TRUNCATE workspace, competitor_learning, scan_targets, site_manifests, manual_scans CASCADE',
  );
});

async function workspace(products: string[] = ['casino'], limit = 3): Promise<void> {
  await client.query(
    `INSERT INTO workspace (id, name, region, website, products, jurisdictions, competitor_limit, created_at)
     VALUES ('default', 'Acme Casino', 'United Kingdom', 'https://www.acme.example/promotions', $1,
             '["UKGC"]', $2, $3)`,
    [JSON.stringify(products), limit, now],
  );
}

let ids = 0;
const deps = {
  saveTarget,
  newId: () => {
    ids += 1;
    return `id-${String(ids)}`;
  },
};

async function targets(): Promise<{ domain: string; active_verticals: string[]; url: string }[]> {
  const { rows } = await client.query<{ domain: string; active_verticals: string[]; url: string }>(
    `SELECT t.domain, t.active_verticals, l.url FROM scan_targets t
       JOIN competitor_learning l USING (competitor_id) ORDER BY t.domain`,
  );
  return rows;
}

async function manualScan(status: string, createdAt: Date): Promise<void> {
  await client.query(
    `INSERT INTO manual_scans (status, created_at, limits) VALUES ($1, $2, '{}')`,
    [status, createdAt],
  );
}

describe('addCompetitor', () => {
  it('adds a scan target with the workspace verticals and a learning row', async () => {
    await workspace(['casino', 'live_casino']);
    expect(await addCompetitor(client, 'https://www.rival.com/promotions', deps)).toEqual({
      ok: true,
      domain: 'rival.com',
    });
    expect(await targets()).toEqual([
      {
        domain: 'rival.com',
        active_verticals: ['casino', 'live_casino', 'multi'],
        url: 'https://www.rival.com/promotions',
      },
    ]);
  });

  it('refuses a duplicate domain, the own website, an invalid address and a full list', async () => {
    await workspace(['casino'], 2);
    await addCompetitor(client, 'https://rival.com/p', deps);
    expect(await addCompetitor(client, 'https://www.rival.com/other', deps)).toEqual({
      ok: false,
      reason: 'duplicate',
    });
    expect(await addCompetitor(client, 'https://acme.example/', deps)).toEqual({
      ok: false,
      reason: 'own_website',
    });
    expect(await addCompetitor(client, 'not a url', deps)).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
    await addCompetitor(client, 'https://second.com/p', deps);
    expect(await addCompetitor(client, 'https://third.com/p', deps)).toEqual({
      ok: false,
      reason: 'limit',
    });
    expect((await targets()).map((t) => t.domain)).toEqual(['rival.com', 'second.com']);
  });

  it('needs a workspace', async () => {
    expect(await addCompetitor(client, 'https://rival.com/p', deps)).toEqual({
      ok: false,
      reason: 'no_workspace',
    });
  });

  it('lists the new competitor as not learned on the scan screen', async () => {
    await workspace();
    await addCompetitor(client, 'https://rival.com/p', deps);
    const capture = await loadCapture(client);
    expect(capture.competitors).toMatchObject([
      { domain: 'rival.com', url: 'https://rival.com/p', learned: false },
    ]);
  });
});

describe('saveProducts', () => {
  it('updates the workspace and every scan target, in catalogue order', async () => {
    await workspace(['casino']);
    await addCompetitor(client, 'https://rival.com/p', deps);
    expect(await saveProducts(client, ['live_casino', 'casino'], now)).toEqual({ ok: true });
    const { rows } = await client.query<{ products: string[] }>(
      `SELECT products FROM workspace WHERE id = 'default'`,
    );
    expect(rows[0]?.products).toEqual(['casino', 'live_casino']);
    expect((await targets())[0]?.active_verticals).toEqual(['casino', 'live_casino', 'multi']);
  });

  it('refuses no product, a product outside the MVP, a duplicate and a missing workspace', async () => {
    expect(await saveProducts(client, ['casino'], now)).toEqual({
      ok: false,
      reason: 'no_workspace',
    });
    await workspace();
    for (const bad of [[], ['poker'], ['casino', 'casino'], [42]]) {
      expect(await saveProducts(client, bad, now)).toEqual({ ok: false, reason: 'invalid' });
    }
  });
});

describe('the re-scan notice', () => {
  it('names an added product until a manual scan created after the change is done', async () => {
    await workspace(['casino']);
    expect(await loadRescanNotice(client)).toBeUndefined();
    await saveProducts(client, ['casino', 'live_casino'], now);
    expect(await loadRescanNotice(client)).toEqual({
      id: `rescan-${String(now.getTime())}`,
      products: ['live_casino'],
    });
    // A scan from before the change, and one that did not finish, change nothing.
    await manualScan('done', new Date('2026-12-01T09:00:00Z'));
    await manualScan('stopped', later);
    expect(await loadRescanNotice(client)).toBeDefined();
    await manualScan('done', later);
    expect(await loadRescanNotice(client)).toBeUndefined();
  });

  it('shows nothing for a removed product', async () => {
    await workspace(['casino', 'live_casino']);
    await saveProducts(client, ['casino'], now);
    expect(await loadRescanNotice(client)).toBeUndefined();
  });

  it('drops a product removed again, and keeps a waiting one when another is added', async () => {
    await workspace(['live_casino']);
    await saveProducts(client, ['casino', 'live_casino'], now);
    await saveProducts(client, ['live_casino'], later);
    expect(await loadRescanNotice(client)).toBeUndefined();

    await saveProducts(client, ['casino', 'live_casino'], now);
    // Removing the other product keeps casino waiting, with the clock of its own change.
    await saveProducts(client, ['casino'], later);
    expect(await loadRescanNotice(client)).toEqual({
      id: `rescan-${String(now.getTime())}`,
      products: ['casino'],
    });
  });

  it('restarts with a new id when a product is added after a re-scan', async () => {
    await workspace(['casino']);
    await saveProducts(client, ['casino', 'live_casino'], now);
    await manualScan('done', now);
    await saveProducts(client, ['live_casino'], later);
    await saveProducts(client, ['casino', 'live_casino'], later);
    expect(await loadRescanNotice(client)).toEqual({
      id: `rescan-${String(later.getTime())}`,
      products: ['casino'],
    });
  });
});

describe('learning after a product change', () => {
  it('learns a site again when its manifest skipped a newly active vertical', async () => {
    await workspace(['casino']);
    await addCompetitor(client, 'https://rival.com/p', deps);
    await client.query(
      `INSERT INTO site_manifests (domain, version, manifest, learned_at, updated_at)
       VALUES ('rival.com', 1, $1, $2, $2)`,
      [
        JSON.stringify({
          skipped: [{ label: 'Live Casino', vertical: 'live_casino', reason: 'inactive_vertical' }],
        }),
        now,
      ],
    );
    expect((await loadCapture(client)).competitors[0]?.learned).toBe(true);
    expect(await countUnlearnedCompetitors(client, 3, ['casino'])).toBe(0);

    await saveProducts(client, ['casino', 'live_casino'], now);
    expect((await loadCapture(client)).competitors[0]?.learned).toBe(false);
    expect(await countUnlearnedCompetitors(client, 3, ['casino', 'live_casino'])).toBe(1);
  });
});

describe('removing a competitor (decisions 22 and 25)', () => {
  /** One competitor with `promotions` stored promotions, `scans` scans and a change per scan. */
  async function competitor(
    id: string,
    domain: string,
    scans: readonly Date[],
    promotions: number,
  ) {
    await saveTarget(client, {
      competitor_id: id,
      domain,
      active_verticals: ['casino'],
      egress: { kind: 'direct' },
    });
    await client.query('INSERT INTO competitor_learning (competitor_id, url) VALUES ($1, $2)', [
      id,
      `https://${domain}/promotions`,
    ]);
    for (let i = 0; i < promotions; i += 1) {
      await client.query(
        `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
           position, anchors, known_fingerprints, known_names, rejected_matches)
         VALUES ($1, $2, 'active', $3, $3, $4, $5, '[]', '[]', '[]', '[]')`,
        [`${id}-p${String(i)}`, id, now, `Offer ${String(i)}`, i],
      );
    }
    for (const at of scans) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
         VALUES ($1, $2::date, $3, $3, true, '{}') RETURNING id`,
        [id, at.toISOString().slice(0, 10), at],
      );
      await client.query(
        `INSERT INTO promotion_changes (competitor_id, scan_run_id, night, promotion_id, name,
           diff, recorded_at)
         VALUES ($1, $2, $3::date, $4, 'Offer 0', '{}', $5)`,
        [id, rows[0]?.id, at.toISOString().slice(0, 10), `${id}-p0`, at],
      );
    }
    await client.query(
      `INSERT INTO competitor_pages (competitor_id, url, position, text_hash, observations)
       VALUES ($1, $2, 0, 'h', '[]')`,
      [id, `https://${domain}/promotions`],
    );
    await client.query(
      `INSERT INTO scan_jobs (competitor_id, night, run_after, status) VALUES ($1, $2::date, $3, 'done')`,
      [id, now.toISOString().slice(0, 10), now],
    );
  }

  const ROWS = [
    'promotion_changes',
    'competitor_promotions',
    'competitor_pages',
    'scan_runs',
    'scan_jobs',
    'competitor_learning',
    'scan_targets',
  ] as const;

  async function rowsOf(id: string): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const table of ROWS) {
      const { rows } = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${table} WHERE competitor_id = $1`,
        [id],
      );
      counts[table] = rows[0]?.n ?? 0;
    }
    return counts;
  }

  beforeEach(async () => {
    await client.query(
      'TRUNCATE promotion_changes, competitor_promotions, competitor_pages, scan_runs, scan_jobs',
    );
    await workspace(['casino']);
  });

  it('names the exact promotions, changes and history start of each competitor', async () => {
    const first = new Date('2026-11-20T02:00:00Z');
    await competitor('c-1', 'leovegas.com', [first, new Date('2026-11-21T02:00:00Z')], 3);
    await competitor('c-2', 'casumo.com', [], 0);
    expect(await loadCompetitorRemovals(client)).toEqual([
      { id: 'c-2', domain: 'casumo.com', promotions: 0, changes: 0 },
      { id: 'c-1', domain: 'leovegas.com', promotions: 3, changes: 2, historyStart: first },
    ]);
  });

  it('deletes every row of that competitor and nothing of the others', async () => {
    await competitor('c-1', 'leovegas.com', [now], 2);
    await competitor('c-2', 'casumo.com', [now], 1);
    const other = await rowsOf('c-2');
    expect(await removeCompetitor(client, 'c-1')).toEqual({ ok: true });
    expect(Object.values(await rowsOf('c-1')).every((n) => n === 0)).toBe(true);
    expect(await rowsOf('c-2')).toEqual(other);
    expect((await loadCompetitorRemovals(client)).map((r) => r.id)).toEqual(['c-2']);
  });

  /** Waits until session `pid` is blocked on a row or advisory lock; fails after 5 s. */
  async function blocked(pid: number): Promise<void> {
    for (let i = 0; i < 100; i += 1) {
      const { rows } = await client.query<{ w: string | null }>(
        'SELECT wait_event_type AS w FROM pg_stat_activity WHERE pid = $1',
        [pid],
      );
      if (rows[0]?.w === 'Lock') return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`session ${String(pid)} never waited for a lock`);
  }

  const pidOf = async (c: pg.Client): Promise<number> =>
    (await c.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]?.pid ?? 0;

  it('waits for a nightly job being claimed, then refuses: a running job is never deleted', async () => {
    await competitor('c-1', 'leovegas.com', [now], 1);
    await client.query(`UPDATE scan_jobs SET status = 'queued' WHERE competitor_id = 'c-1'`);
    const night = await connect();
    const remover = await connect();
    try {
      // The night worker claims the job (claimDue) but has not committed yet.
      await night.query('BEGIN');
      await night.query(
        `UPDATE scan_jobs SET status = 'running', claimed_at = now() WHERE competitor_id = 'c-1'`,
      );
      const removing = removeCompetitor(remover, 'c-1');
      await blocked(await pidOf(remover));
      await night.query('COMMIT');
      expect(await removing).toEqual({ ok: false, reason: 'scan_running' });
      expect(await rowsOf('c-1')).toMatchObject({ scan_jobs: 1, scan_targets: 1 });
    } finally {
      await night.query('ROLLBACK').catch(() => undefined);
      await night.end();
      await remover.end();
    }
  });

  it('a manual run cannot be created while a removal holds the workspace', async () => {
    await competitor('c-1', 'leovegas.com', [now], 1);
    const remover = await connect();
    const starter = await connect();
    try {
      // A removal in progress: it has locked the workspace row and passed its busy check.
      await remover.query('BEGIN');
      await remover.query(`SELECT 1 FROM workspace WHERE id = 'default' FOR UPDATE`);
      const starting = createRun(starter, {
        items: [{ key: 'competitor:c-1', learn: false }],
        limits: { runUsd: 1, monthUsd: 10, modelCalls: 10 },
        now,
      });
      await blocked(await pidOf(starter));
      await remover.query(`DELETE FROM scan_targets WHERE competitor_id = 'c-1'`);
      await remover.query('COMMIT');
      // The run is created only after the removal: its item is then skipped as not in setup.
      expect(await starting).toMatchObject({ id: expect.any(Number) });
    } finally {
      await remover.query('ROLLBACK').catch(() => undefined);
      await remover.end();
      await starter.end();
    }
  });

  it('refuses an unknown competitor and any removal while a scan runs', async () => {
    await competitor('c-1', 'leovegas.com', [now], 1);
    expect(await removeCompetitor(client, 'nope')).toEqual({ ok: false, reason: 'not_found' });
    await manualScan('running', now);
    expect(await removeCompetitor(client, 'c-1')).toEqual({ ok: false, reason: 'scan_running' });
    expect((await rowsOf('c-1'))['scan_targets']).toBe(1);
  });
});
