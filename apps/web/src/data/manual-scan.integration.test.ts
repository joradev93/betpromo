import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { scanLimits } from '../../../worker/src/manual/limits.ts';
import {
  appendStep,
  claimQueued,
  heartbeat,
  latestRun,
  requestStop,
} from '../../../worker/src/manual/store.ts';
import { saveTarget } from '../../../worker/src/targets.ts';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import {
  claimLearningDriver,
  learnSites,
  runFeed,
  startPreview,
  startRetryRun,
  startRun,
  storeLearningOutcome,
  storeLearningProgress,
} from './manual-scan.ts';

let client: pg.Client;
let drop: () => Promise<void>;
const now = new Date('2026-12-15T10:00:00Z');
const later = (ms: number): Date => new Date(now.getTime() + ms);

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10f_manual_scan'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query(
    'TRUNCATE workspace, own_sources, competitor_learning, scan_targets, scan_runs, site_manifests, manual_scans, worker_heartbeat CASCADE',
  );
  await workspace();
});

async function workspace(): Promise<void> {
  await client.query(
    `INSERT INTO workspace (id, name, region, website, products, jurisdictions, competitor_limit, created_at)
     VALUES ('default', 'Acme Casino', 'United Kingdom', $1, $2, '["UKGC"]', 3, $3)`,
    ['https://www.acme.example/promotions', JSON.stringify(['casino', 'live_casino']), now],
  );
}

async function competitor(id: string, domain: string, url?: string): Promise<void> {
  await saveTarget(client, {
    competitor_id: id,
    domain,
    active_verticals: ['casino', 'live_casino', 'multi'],
    egress: { kind: 'direct' },
  });
  if (url !== undefined) {
    await client.query('INSERT INTO competitor_learning (competitor_id, url) VALUES ($1, $2)', [
      id,
      url,
    ]);
  }
}

async function manifest(domain: string): Promise<void> {
  await client.query(
    `INSERT INTO site_manifests (domain, version, manifest, learned_at, updated_at)
     VALUES ($1, 1, '{}', $2, $2)`,
    [domain, now],
  );
}

async function website(): Promise<void> {
  await client.query(
    `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at) VALUES
       ('s-web', 'website', 'https://www.acme.example/promotions', 'https://www.acme.example/promotions', NULL, $1)`,
    [now],
  );
}

async function document(id: string, name: string, addedAt: Date): Promise<void> {
  await client.query(
    `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at)
     VALUES ($1, 'document', $2, $3, 2048, $4)`,
    [id, `f-${id}`, name, addedAt],
  );
}

/** The scan worker's heartbeat, `agoMs` before `now`. */
async function workerSeen(agoMs: number, pid = 123): Promise<void> {
  await heartbeat(client, 'serve', pid, later(-agoMs));
}

async function started(): Promise<number> {
  const r = await startRun(client, now);
  if ('refused' in r) throw new Error(`refused: ${r.refused}`);
  return r.id;
}

/** A run learning the own website and casumo.com (c-2). */
async function learningRun(): Promise<number> {
  await website();
  await competitor('c-2', 'casumo.com', 'https://casumo.com/en/promotions');
  await workerSeen(1_000);
  return started();
}

async function runCount(): Promise<number> {
  const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM manual_scans');
  return rows[0]?.n ?? -1;
}

async function websiteFailure(): Promise<{
  last_failure: string | null;
  last_attempt_at: Date | null;
}> {
  const { rows } = await client.query<{
    last_failure: string | null;
    last_attempt_at: Date | null;
  }>("SELECT last_failure, last_attempt_at FROM own_sources WHERE id = 's-web'");
  const row = rows[0];
  if (row === undefined) throw new Error('no website row');
  return row;
}

async function competitorFailure(
  id: string,
): Promise<{ last_failure: string | null; last_attempt_at: Date | null }> {
  const { rows } = await client.query<{
    last_failure: string | null;
    last_attempt_at: Date | null;
  }>('SELECT last_failure, last_attempt_at FROM competitor_learning WHERE competitor_id = $1', [
    id,
  ]);
  const row = rows[0];
  if (row === undefined) throw new Error(`no learning row for ${id}`);
  return row;
}

async function reconLines(runId: number, itemKey: string): Promise<string[]> {
  const { rows } = await client.query<{ data: { text: string }; phase: string; state: string }>(
    `SELECT data, phase, state FROM manual_scan_steps
      WHERE run_id = $1 AND item_key = $2 AND kind = 'recon_line' ORDER BY id`,
    [runId, itemKey],
  );
  for (const r of rows) expect(r).toMatchObject({ phase: 'learn', state: 'done' });
  return rows.map((r) => r.data.text);
}

describe('startPreview and startRun', () => {
  it('preview lists own website, documents and competitors in reading order with learn flags', async () => {
    await website();
    await document('s-doc-2', 'terms.pdf', later(2_000));
    await document('s-doc-1', 'q3-promos.pdf', later(1_000));
    await competitor('c-1', 'leovegas.com', 'https://www.leovegas.com/promotions');
    await competitor('c-2', 'casumo.com', 'https://casumo.com/en/promotions');
    // An S10b-era competitor: no promotions page address, so it cannot be learned.
    await competitor('c-3', 'betway.com');
    await manifest('leovegas.com');
    await workerSeen(1_000);

    const preview = await startPreview(client, now);
    expect(preview.toLearn).toEqual([
      { key: 'own-website', label: 'https://www.acme.example/promotions' },
      { key: 'competitor:c-2', label: 'casumo.com' },
    ]);
    expect(preview.toRead).toEqual([
      { key: 'own-website', label: 'https://www.acme.example/promotions' },
      { key: 'doc:s-doc-1', label: 'q3-promos.pdf' },
      { key: 'doc:s-doc-2', label: 'terms.pdf' },
      { key: 'competitor:c-3', label: 'betway.com' },
      { key: 'competitor:c-2', label: 'casumo.com' },
      { key: 'competitor:c-1', label: 'leovegas.com' },
    ]);
    expect(preview.limits).toEqual(scanLimits());
    expect(preview.monthSpent).toBe(0);
    expect(preview.workerRunning).toBe(true);
    expect(preview.refusal).toBeUndefined();

    await started();
    const run = await latestRun(client);
    expect(run?.status).toBe('learning');
    expect(run?.limits).toEqual(scanLimits());
    expect(run?.items).toEqual([
      { key: 'own-website', learn: true },
      { key: 'doc:s-doc-1', learn: false },
      { key: 'doc:s-doc-2', learn: false },
      { key: 'competitor:c-3', learn: false },
      { key: 'competitor:c-2', learn: true },
      { key: 'competitor:c-1', learn: false },
      { key: 'compliance', learn: false },
      { key: 'comparison', learn: false },
    ]);
  });

  it('the own website is learned when its domain, without www, has a site manifest', async () => {
    await website();
    await manifest('acme.example');
    await workerSeen(1_000);
    expect((await startPreview(client, now)).toLearn).toEqual([]);
    await started();
    const run = await latestRun(client);
    expect(run?.status).toBe('queued');
    expect(run?.items[0]).toEqual({ key: 'own-website', learn: false });
  });

  it('without a website source there is no own-website item', async () => {
    await document('s-doc-1', 'q3-promos.pdf', now);
    await workerSeen(1_000);
    await started();
    expect((await latestRun(client))?.items.map((i) => i.key)).toEqual([
      'doc:s-doc-1',
      'compliance',
      'comparison',
    ]);
  });

  it('start is refused without a worker heartbeat', async () => {
    await workerSeen(16_000);
    const preview = await startPreview(client, now);
    expect(preview.workerRunning).toBe(false);
    expect(preview.refusal).toBe('worker_not_running');
    expect(await startRun(client, now)).toEqual({ refused: 'worker_not_running' });
    expect(await runCount()).toBe(0);
  });

  it('a heartbeat 14 s old counts as a running worker', async () => {
    await workerSeen(14_000);
    expect((await startPreview(client, now)).workerRunning).toBe(true);
    expect('id' in (await startRun(client, now))).toBe(true);
  });

  it('start is refused at the month limit', async () => {
    const limits = scanLimits();
    await workerSeen(1_000);
    // An ended run earlier this month spent exactly the month limit.
    const id = await started();
    await requestStop(client, id);
    await client.query('UPDATE manual_scans SET spent_usd = $2 WHERE id = $1', [
      id,
      limits.monthUsd,
    ]);
    const preview = await startPreview(client, now);
    expect(preview.monthSpent).toBe(limits.monthUsd);
    expect(preview.refusal).toBe('month_limit');
    expect(await startRun(client, now)).toEqual({ refused: 'month_limit' });
    expect(await runCount()).toBe(1);

    // Just below the limit: allowed.
    await client.query('UPDATE manual_scans SET spent_usd = $2 WHERE id = $1', [
      id,
      limits.monthUsd - 0.01,
    ]);
    expect((await startPreview(client, now)).refusal).toBeUndefined();
    expect('id' in (await startRun(client, now))).toBe(true);
  });

  it('start is refused while a run is active', async () => {
    await workerSeen(1_000);
    await started();
    expect((await startPreview(client, now)).refusal).toBe('already_running');
    expect(await startRun(client, now)).toEqual({ refused: 'already_running' });
    expect(await runCount()).toBe(1);
  });

  it('refusals come in order: worker not running, then month limit, then already running', async () => {
    await workerSeen(1_000);
    const id = await started();
    await client.query('UPDATE manual_scans SET spent_usd = $2 WHERE id = $1', [
      id,
      scanLimits().monthUsd,
    ]);
    expect(await startRun(client, now)).toEqual({ refused: 'month_limit' });
    await client.query('DELETE FROM worker_heartbeat');
    expect(await startRun(client, now)).toEqual({ refused: 'worker_not_running' });
  });
});

describe('learnSites', () => {
  it('the website by its stored address and domain without www, then each competitor with a page address', async () => {
    await website();
    await competitor('c-2', 'casumo.com', 'https://casumo.com/en/promotions');
    await competitor('c-1', 'betway.com');
    expect(await learnSites(client)).toEqual([
      {
        key: 'own-website',
        url: 'https://www.acme.example/promotions',
        domain: 'acme.example',
      },
      { key: 'competitor:c-2', url: 'https://casumo.com/en/promotions', domain: 'casumo.com' },
    ]);
  });

  it('no website source: competitors only', async () => {
    await competitor('c-2', 'casumo.com', 'https://casumo.com/en/promotions');
    expect((await learnSites(client)).map((s) => s.key)).toEqual(['competitor:c-2']);
  });
});

describe('learning reports', () => {
  it('a learning outcome stores the failure and queues the run after the last site', async () => {
    const runId = await learningRun();
    await client.query(
      "UPDATE own_sources SET last_failure = 'Found no promotions on this page', last_attempt_at = $1 WHERE id = 's-web'",
      [later(-86_400_000)],
    );

    // Learned: the website's old failure is cleared, its attempt time stays.
    expect(
      await storeLearningOutcome(client, runId, 'own-website', 'tab-a', { kind: 'learned' }, now),
    ).toEqual({ driver: true });
    expect(await websiteFailure()).toEqual({
      last_failure: null,
      last_attempt_at: later(-86_400_000),
    });
    expect((await latestRun(client))?.status).toBe('learning');

    // Failed: the reason (already plain words) and the attempt time are stored; the run queues.
    await storeLearningOutcome(
      client,
      runId,
      'competitor:c-2',
      'tab-a',
      { kind: 'failed', reason: 'The site took too long to answer' },
      later(1_000),
    );
    expect(await competitorFailure('c-2')).toEqual({
      last_failure: 'The site took too long to answer',
      last_attempt_at: later(1_000),
    });
    expect((await latestRun(client))?.status).toBe('queued');
    const { rows } = await client.query<{ item_key: string; state: string; data: unknown }>(
      `SELECT item_key, state, data FROM manual_scan_steps
        WHERE run_id = $1 AND kind = 'learn_outcome' ORDER BY id`,
      [runId],
    );
    expect(rows).toEqual([
      { item_key: 'own-website', state: 'done', data: { kind: 'learned' } },
      {
        item_key: 'competitor:c-2',
        state: 'failed',
        data: { kind: 'failed', reason: 'The site took too long to answer' },
      },
    ]);
  });

  it('a failed own website stores its reason on the website row', async () => {
    const runId = await learningRun();
    await storeLearningOutcome(
      client,
      runId,
      'own-website',
      'tab-a',
      { kind: 'failed', reason: 'Found no promotions on this page' },
      now,
    );
    expect(await websiteFailure()).toEqual({
      last_failure: 'Found no promotions on this page',
      last_attempt_at: now,
    });
  });

  it('a skipped learn item (no extension) stores no failure and the site is skipped in reading', async () => {
    const runId = await learningRun();
    for (const key of ['own-website', 'competitor:c-2']) {
      await storeLearningOutcome(
        client,
        runId,
        key,
        'tab-a',
        { kind: 'skipped', reason: 'needs_extension' },
        now,
      );
    }
    expect(await websiteFailure()).toEqual({ last_failure: null, last_attempt_at: null });
    expect(await competitorFailure('c-2')).toEqual({ last_failure: null, last_attempt_at: null });
    // The worker skips a site by its stored learn outcome (run.ts `skippedByLearning`).
    const { rows } = await client.query<{ item_key: string; state: string; data: unknown }>(
      `SELECT item_key, state, data FROM manual_scan_steps
        WHERE run_id = $1 AND kind = 'learn_outcome' ORDER BY id`,
      [runId],
    );
    expect(rows).toEqual([
      {
        item_key: 'own-website',
        state: 'skipped',
        data: { kind: 'skipped', reason: 'needs_extension' },
      },
      {
        item_key: 'competitor:c-2',
        state: 'skipped',
        data: { kind: 'skipped', reason: 'needs_extension' },
      },
    ]);
    expect((await latestRun(client))?.status).toBe('queued');
  });

  it('an item that is not learned in the run is refused', async () => {
    const runId = await learningRun();
    await expect(
      storeLearningOutcome(client, runId, 'compliance', 'tab-a', { kind: 'learned' }, now),
    ).rejects.toThrow();
    await expect(
      storeLearningOutcome(client, runId, 'competitor:c-9', 'tab-a', { kind: 'learned' }, now),
    ).rejects.toThrow();
    await expect(
      storeLearningProgress(client, runId, 'compliance', 'tab-a', ['line'], now),
    ).rejects.toThrow();
    await expect(
      storeLearningOutcome(client, runId + 1, 'own-website', 'tab-a', { kind: 'learned' }, now),
    ).rejects.toThrow();
    expect((await latestRun(client))?.status).toBe('learning');
  });

  it('progress appends only the lines beyond those already stored', async () => {
    const runId = await learningRun();
    expect(
      await storeLearningProgress(client, runId, 'competitor:c-2', 'tab-a', ['Opening'], now),
    ).toEqual({ driver: true });
    await storeLearningProgress(
      client,
      runId,
      'competitor:c-2',
      'tab-a',
      ['Opening', 'Found 12 promotions', 'Reading terms'],
      later(1_000),
    );
    await storeLearningProgress(
      client,
      runId,
      'competitor:c-2',
      'tab-a',
      ['Opening', 'Found 12 promotions', 'Reading terms'],
      later(2_000),
    );
    expect(await reconLines(runId, 'competitor:c-2')).toEqual([
      'Opening',
      'Found 12 promotions',
      'Reading terms',
    ]);
    // Lines are counted per item.
    await storeLearningProgress(client, runId, 'own-website', 'tab-a', ['Opening'], later(3_000));
    expect(await reconLines(runId, 'own-website')).toEqual(['Opening']);
  });

  it('only one tab drives learning', async () => {
    const runId = await learningRun();
    expect(await claimLearningDriver(client, runId, 'tab-a', now)).toBe(true);
    expect(await claimLearningDriver(client, runId, 'tab-a', later(1_000))).toBe(true);
    // Tab B within 5 s of tab A's last report: not the driver, and writes nothing.
    expect(
      await storeLearningProgress(client, runId, 'competitor:c-2', 'tab-b', ['x'], later(3_000)),
    ).toEqual({ driver: false });
    expect(
      await storeLearningOutcome(
        client,
        runId,
        'competitor:c-2',
        'tab-b',
        { kind: 'failed', reason: 'The site took too long to answer' },
        later(3_000),
      ),
    ).toEqual({ driver: false });
    expect(await reconLines(runId, 'competitor:c-2')).toEqual([]);
    expect(await competitorFailure('c-2')).toEqual({ last_failure: null, last_attempt_at: null });
    // Tab A silent for 6 s: tab B takes over, and tab A no longer drives.
    expect(
      await storeLearningProgress(client, runId, 'competitor:c-2', 'tab-b', ['x'], later(7_000)),
    ).toEqual({ driver: true });
    expect(await claimLearningDriver(client, runId, 'tab-a', later(8_000))).toBe(false);
    expect(await reconLines(runId, 'competitor:c-2')).toEqual(['x']);
  });

  it('after Stop no tab drives: progress and outcome write nothing', async () => {
    const runId = await learningRun();
    expect(
      await storeLearningProgress(client, runId, 'competitor:c-2', 'tab-a', ['x'], now),
    ).toEqual({ driver: true });
    await requestStop(client, runId);
    expect(
      await storeLearningProgress(
        client,
        runId,
        'competitor:c-2',
        'tab-a',
        ['x', 'y'],
        later(1_000),
      ),
    ).toEqual({ driver: false });
    expect(
      await storeLearningOutcome(
        client,
        runId,
        'competitor:c-2',
        'tab-a',
        { kind: 'failed', reason: 'The site took too long to answer' },
        later(1_000),
      ),
    ).toEqual({ driver: false });
    expect(await reconLines(runId, 'competitor:c-2')).toEqual(['x']);
    expect(await competitorFailure('c-2')).toEqual({ last_failure: null, last_attempt_at: null });
  });

  it('a retried outcome for a settled site stores one outcome step', async () => {
    const runId = await learningRun();
    for (let i = 0; i < 2; i += 1) {
      await storeLearningOutcome(client, runId, 'own-website', 'tab-a', { kind: 'learned' }, now);
    }
    const { rows } = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM manual_scan_steps
        WHERE run_id = $1 AND item_key = 'own-website' AND kind = 'learn_outcome'`,
      [runId],
    );
    expect(rows[0]?.n).toBe(1);
  });
});

describe('runFeed', () => {
  async function runningRun(pid: number): Promise<number> {
    await workerSeen(1_000, pid);
    const id = await started();
    const claimed = await claimQueued(client, now, `serve:${String(pid)}`);
    expect(claimed?.id).toBe(id);
    return id;
  }

  it('runFeed fails a running run whose worker heartbeat is older than 60 s', async () => {
    const id = await runningRun(123);
    await client.query("UPDATE worker_heartbeat SET seen_at = $1 WHERE worker = 'serve'", [
      later(-61_000),
    ]);
    const feed = await runFeed(client, 0, now);
    expect(feed.workerRunning).toBe(false);
    expect(feed.run).toMatchObject({ id, status: 'failed', endReason: 'worker_stopped' });
    expect(feed.recent.map((r) => r.id)).toEqual([id]);
  });

  it('runFeed leaves a running run whose worker beat 59 s ago', async () => {
    const id = await runningRun(123);
    await client.query("UPDATE worker_heartbeat SET seen_at = $1 WHERE worker = 'serve'", [
      later(-59_000),
    ]);
    const feed = await runFeed(client, 0, now);
    expect(feed.run).toMatchObject({ id, status: 'running' });
    expect(feed.recent).toEqual([]);
  });

  it('runFeed returns steps after the given id and the last 5 ended runs', async () => {
    await workerSeen(1_000);
    const ended: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const id = await started();
      await requestStop(client, id);
      ended.push(id);
    }
    const id = await learningRun();
    const first = await appendStep(
      client,
      id,
      {
        itemKey: 'own-website',
        phase: 'learn',
        kind: 'recon_line',
        data: { text: 'a' },
        state: 'done',
      },
      now,
    );
    const second = await appendStep(
      client,
      id,
      {
        itemKey: 'own-website',
        phase: 'learn',
        kind: 'recon_line',
        data: { text: 'b' },
        state: 'done',
      },
      now,
    );
    await client.query('UPDATE manual_scans SET spent_usd = 1.25 WHERE id = $1', [ended[5]]);

    const feed = await runFeed(client, first, now);
    expect(feed.run).toMatchObject({ id, status: 'learning' });
    expect(feed.steps.map((s) => s.id)).toEqual([second]);
    expect(feed.steps[0]).toMatchObject({ itemKey: 'own-website', data: { text: 'b' } });
    expect(feed.recent.map((r) => r.id)).toEqual(ended.slice(1).reverse());
    expect(feed.recent.every((r) => r.status === 'stopped')).toBe(true);
    expect(feed.workerRunning).toBe(true);
    expect(feed.monthSpent).toBe(1.25);

    expect((await runFeed(client, 0, now)).steps.map((s) => s.id)).toEqual([first, second]);
  });

  it('runFeed without any run', async () => {
    const feed = await runFeed(client, 0, now);
    expect(feed).toEqual({ steps: [], workerRunning: false, monthSpent: 0, recent: [] });
  });
});

describe('reading a page again (owner request 2026-12-03)', () => {
  const page = (index: number, name: string, failure = 'not_sure') => ({
    itemKey: 'own-website' as const,
    phase: 'read' as const,
    kind: 'item_started',
    data: { index, total: 30, name, end: 'item_failed', failure },
    state: 'failed' as const,
  });

  /** A finished full run whose own website left pages 1 and 10 not read. */
  async function fullRun(): Promise<number> {
    await website();
    await manifest('acme.example');
    await workerSeen(1_000);
    const id = await started();
    await appendStep(client, id, page(1, 'Ultra'), now);
    await appendStep(client, id, page(10, 'Wheel'), now);
    await client.query("UPDATE manual_scans SET status = 'done', finished_at = $2 WHERE id = $1", [
      id,
      now,
    ]);
    return id;
  }

  it('starts a run that reads that page, then checks and compares', async () => {
    const full = await fullRun();
    const r = await startRetryRun(client, now, { run: full, itemKey: 'own-website', index: 10 });
    if ('refused' in r) throw new Error(`refused: ${r.refused}`);
    const run = await latestRun(client);
    expect(run?.id).toBe(r.id);
    expect(run?.status).toBe('queued');
    expect(run?.items).toEqual([
      { key: 'own-website', learn: false, retry: { of: full, index: 10 } },
      { key: 'compliance', learn: false },
      { key: 'comparison', learn: false },
    ]);
  });

  it('refuses a page that was read, and is refused like any start while a run is active', async () => {
    const full = await fullRun();
    await expect(
      startRetryRun(client, now, { run: full, itemKey: 'own-website', index: 2 }),
    ).rejects.toThrow();
    await startRetryRun(client, now, { run: full, itemKey: 'own-website', index: 10 });
    expect(
      await startRetryRun(client, now, { run: full, itemKey: 'own-website', index: 1 }),
    ).toEqual({ refused: 'already_running' });
  });

  it('the feed keeps the full run pages still not read, by the last attempt of each', async () => {
    const full = await fullRun();
    const before = await runFeed(client, 0, now);
    expect(before.notRead).toEqual({
      run: full,
      pages: [
        { itemKey: 'own-website', index: 1, total: 30, name: 'Ultra', failure: 'not_sure' },
        { itemKey: 'own-website', index: 10, total: 30, name: 'Wheel', failure: 'not_sure' },
      ],
    });
    // Page 10 read again and read: only page 1 is left, and the feed still names the full run.
    const r = await startRetryRun(client, now, { run: full, itemKey: 'own-website', index: 10 });
    if ('refused' in r) throw new Error('refused');
    await appendStep(
      client,
      r.id,
      {
        ...page(11, 'Wheel'),
        state: 'done',
        data: { index: 11, total: 31, end: 'item_parsed', kept: 1 },
      },
      now,
    );
    await client.query("UPDATE manual_scans SET status = 'done' WHERE id = $1", [r.id]);
    const after = await runFeed(client, 0, now);
    expect(after.run?.id).toBe(r.id);
    expect(after.notRead).toEqual({
      run: full,
      pages: [{ itemKey: 'own-website', index: 1, total: 30, name: 'Ultra', failure: 'not_sure' }],
    });
    // Page 1 read again and not read again: it stays, with the new failure.
    const r2 = await startRetryRun(client, now, { run: full, itemKey: 'own-website', index: 1 });
    if ('refused' in r2) throw new Error('refused');
    await appendStep(client, r2.id, page(1, 'Ultra', 'parse_failed'), now);
    expect((await runFeed(client, 0, now)).notRead?.pages).toEqual([
      { itemKey: 'own-website', index: 1, total: 30, name: 'Ultra', failure: 'parse_failed' },
    ]);
  });
});
