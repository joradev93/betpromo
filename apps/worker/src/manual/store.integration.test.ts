import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../test/db.ts';
import { scanLimits } from './limits.ts';
import {
  addSpend,
  appendStep,
  claimLearningDriver,
  claimQueued,
  clearHeartbeat,
  createRun,
  failDeadRuns,
  finishRun,
  heartbeat,
  latestRun,
  markLearned,
  monthSpent,
  otherWorkerAlive,
  recentRuns,
  requestStop,
  setStepState,
  stepsAfter,
  workerAlive,
  type RunItem,
} from './store.ts';

const limits = scanLimits({});
const T0 = new Date('2026-11-30T10:00:00Z');
const learnItems: RunItem[] = [
  { key: 'own-website', learn: true },
  { key: 'competitor:c-1', learn: true },
  { key: 'compliance', learn: false },
];
const readItems: RunItem[] = [
  { key: 'competitor:c-1', learn: false },
  { key: 'comparison', learn: false },
];

let db: Awaited<ReturnType<typeof freshDatabase>>;
let client: pg.Client;

async function start(items: readonly RunItem[], now = T0): Promise<number> {
  const r = await createRun(client, { items, limits, now });
  if ('refused' in r) throw new Error('refused');
  return r.id;
}

beforeAll(async () => {
  db = await freshDatabase('betpromo_s10f_store');
  client = db.client;
});
afterAll(async () => {
  await db.drop();
});
beforeEach(async () => {
  await client.query('DELETE FROM manual_scans');
  await client.query('DELETE FROM worker_heartbeat');
});

describe('manual scan store', () => {
  it('a second active run is refused', async () => {
    await start(readItems);
    const second = await createRun(client, { items: readItems, limits, now: T0 });
    expect(second).toEqual({ refused: 'already_running' });
    expect((await recentRuns(client, 10)).length).toBe(1);
  });

  it('a run with nothing to learn starts queued, and keeps its items in order and its limits', async () => {
    const id = await start(readItems);
    const run = await latestRun(client);
    expect(run).toMatchObject({ id, status: 'queued', stopRequested: false, spentUsd: 0 });
    expect(run?.items).toEqual(readItems);
    expect(run?.limits).toEqual(limits);
  });

  it('a run with something to learn starts learning', async () => {
    await start(learnItems);
    expect((await latestRun(client))?.status).toBe('learning');
  });

  it('learning moves to queued after the last learn item settles', async () => {
    const id = await start(learnItems);
    expect(await markLearned(client, id, 'own-website', { kind: 'learned' }, T0)).toBe('learning');
    expect(
      await markLearned(client, id, 'competitor:c-1', { kind: 'failed', reason: 'blocked' }, T0),
    ).toBe('queued');
    const steps = await stepsAfter(client, id, 0);
    expect(steps.map((s) => [s.itemKey, s.kind, s.state])).toEqual([
      ['own-website', 'learn_outcome', 'done'],
      ['competitor:c-1', 'learn_outcome', 'failed'],
    ]);
    expect(steps[1]?.data).toEqual({ kind: 'failed', reason: 'blocked' });
  });

  it('a skipped learn outcome is a skipped step', async () => {
    const id = await start([{ key: 'own-website', learn: true }]);
    await markLearned(
      client,
      id,
      'own-website',
      { kind: 'skipped', reason: 'needs_extension' },
      T0,
    );
    expect((await stepsAfter(client, id, 0))[0]?.state).toBe('skipped');
  });

  it('markLearned is a no-op after the run was stopped', async () => {
    const id = await start(learnItems);
    await requestStop(client, id);
    expect(await markLearned(client, id, 'own-website', { kind: 'learned' }, T0)).toBe('stopped');
    expect(await stepsAfter(client, id, 0)).toEqual([]);
  });

  it('stop while learning ends the run at once', async () => {
    const id = await start(learnItems);
    await requestStop(client, id);
    const run = await latestRun(client);
    expect(run).toMatchObject({ id, status: 'stopped', endReason: 'stopped_by_you' });
    expect(run?.finishedAt).toBeDefined();
    // the slot is free again
    expect(await createRun(client, { items: readItems, limits, now: T0 })).toHaveProperty('id');
  });

  it('stop while queued ends the run at once', async () => {
    await start(readItems);
    await requestStop(client, (await latestRun(client))?.id ?? 0);
    expect((await latestRun(client))?.status).toBe('stopped');
  });

  it('stop while running only sets stop_requested', async () => {
    const id = await start(readItems);
    await claimQueued(client, T0, 'w1:1');
    await requestStop(client, id);
    expect(await latestRun(client)).toMatchObject({
      status: 'running',
      stopRequested: true,
    });
    expect((await latestRun(client))?.endReason).toBeUndefined();
  });

  it('stop on a finished run changes nothing', async () => {
    const id = await start(readItems);
    await claimQueued(client, T0, 'w1:1');
    await finishRun(client, id, 'done', undefined, T0, 'w1:1');
    await requestStop(client, id);
    expect(await latestRun(client)).toMatchObject({ status: 'done', stopRequested: false });
  });

  it('claimQueued claims one run once', async () => {
    const id = await start(readItems);
    const other = new pg.Client({
      host: client.host,
      port: client.port,
      user: client.user,
      password: client.password,
      database: client.database,
    });
    await other.connect();
    try {
      const [a, b] = await Promise.all([
        claimQueued(client, T0, 'w1:1'),
        claimQueued(other, T0, 'w2:2'),
      ]);
      const claimed = [a, b].filter((r) => r !== undefined);
      expect(claimed).toHaveLength(1);
      expect(claimed[0]).toMatchObject({ id, status: 'running' });
      expect(claimed[0]?.startedAt).toBe(T0.toISOString());
    } finally {
      await other.end();
    }
  });

  it('claimQueued takes the oldest queued run and ignores learning runs', async () => {
    await start(learnItems);
    expect(await claimQueued(client, T0, 'w1:1')).toBeUndefined();
  });

  it('a queued run survives a dead worker; a running one fails', async () => {
    const queued = await start(readItems);
    await heartbeat(client, 'w1', 1, new Date(T0.getTime() - 120_000));
    const later = new Date(T0.getTime());
    expect(await failDeadRuns(client, later, 60_000)).toBe(0);
    expect((await latestRun(client))?.status).toBe('queued');

    await claimQueued(client, T0, 'w1:1');
    expect(await failDeadRuns(client, later, 60_000)).toBe(1);
    expect(await latestRun(client)).toMatchObject({
      id: queued,
      status: 'failed',
      endReason: 'worker_stopped',
    });
  });

  it('dead worker, then a new worker (same name, new pid) heartbeats, then the old run fails', async () => {
    const id = await start(readItems);
    await heartbeat(client, 'w', 100, T0);
    await claimQueued(client, T0, 'w:100');
    const later = new Date(T0.getTime() + 120_000);
    await heartbeat(client, 'w', 200, later); // restarted worker, fresh heartbeat first
    expect(await failDeadRuns(client, later, 60_000)).toBe(1);
    expect(await latestRun(client)).toMatchObject({
      id,
      status: 'failed',
      endReason: 'worker_stopped',
    });
  });

  it('finishRun after failDeadRuns returns false and keeps failed', async () => {
    const id = await start(readItems);
    await heartbeat(client, 'w', 100, T0);
    await claimQueued(client, T0, 'w:100');
    const later = new Date(T0.getTime() + 120_000);
    await failDeadRuns(client, later, 60_000);
    expect(await finishRun(client, id, 'done', undefined, later, 'w:100')).toBe(false);
    expect(await latestRun(client)).toMatchObject({
      status: 'failed',
      endReason: 'worker_stopped',
    });
  });

  it('finishRun by the claimant returns true; by another worker returns false', async () => {
    const id = await start(readItems);
    await claimQueued(client, T0, 'w:100');
    expect(await finishRun(client, id, 'done', undefined, T0, 'w:999')).toBe(false);
    expect(await finishRun(client, id, 'done', undefined, T0, 'w:100')).toBe(true);
    expect((await latestRun(client))?.status).toBe('done');
  });

  it('a duplicate item key throws instead of being refused as already running', async () => {
    await expect(
      createRun(client, {
        items: [
          { key: 'compliance', learn: false },
          { key: 'compliance', learn: false },
        ],
        limits,
        now: T0,
      }),
    ).rejects.toThrow(/manual_scan_items_pkey/);
    expect(await latestRun(client)).toBeUndefined();
  });

  it('a running run with a fresh heartbeat is left alone', async () => {
    await start(readItems);
    await claimQueued(client, T0, 'w1:1');
    await heartbeat(client, 'w1', 1, new Date(T0.getTime() - 10_000));
    expect(await failDeadRuns(client, T0, 60_000)).toBe(0);
    expect((await latestRun(client))?.status).toBe('running');
  });

  it('workerAlive follows the heartbeat', async () => {
    expect(await workerAlive(client, T0, 15_000)).toBe(false);
    await heartbeat(client, 'w1', 7, new Date(T0.getTime() - 10_000));
    expect(await workerAlive(client, T0, 15_000)).toBe(true);
    await heartbeat(client, 'w1', 7, new Date(T0.getTime() - 20_000));
    expect(await workerAlive(client, T0, 15_000)).toBe(false);
  });

  it('otherWorkerAlive names another live process of the same worker name, and nothing else', async () => {
    // No heartbeat row yet.
    expect(await otherWorkerAlive(client, 'serve', 200, T0, 15_000)).toBeUndefined();
    // Another process (pid 100) beat 10 s ago: alive.
    await heartbeat(client, 'serve', 100, new Date(T0.getTime() - 10_000));
    expect(await otherWorkerAlive(client, 'serve', 200, T0, 15_000)).toBe(100);
    // The row is this process's own pid: not another worker.
    expect(await otherWorkerAlive(client, 'serve', 100, T0, 15_000)).toBeUndefined();
    // Another worker name does not count.
    expect(await otherWorkerAlive(client, 'night', 200, T0, 15_000)).toBeUndefined();
    // Its last beat is older than 15 s: dead, so a restart may take over.
    await heartbeat(client, 'serve', 100, new Date(T0.getTime() - 16_000));
    expect(await otherWorkerAlive(client, 'serve', 200, T0, 15_000)).toBeUndefined();
  });

  it('clearHeartbeat removes only the row of this pid, so the next worker may start at once', async () => {
    await heartbeat(client, 'serve', 100, new Date(T0.getTime() - 1_000));
    // Another pid does not remove the row: it is not its own.
    await clearHeartbeat(client, 'serve', 200);
    expect(await otherWorkerAlive(client, 'serve', 300, T0, 15_000)).toBe(100);
    // Its own clean stop does.
    await clearHeartbeat(client, 'serve', 100);
    expect(await otherWorkerAlive(client, 'serve', 300, T0, 15_000)).toBeUndefined();
    expect(await workerAlive(client, T0, 15_000)).toBe(false);
  });

  it('month spend counts manual runs of the local calendar month', async () => {
    // +04:00 local: 2026-11-30T23:59 is 19:59Z, 2026-12-01T00:01 is 20:01Z on the 30th.
    const a = await start(readItems, new Date('2026-11-30T19:59:00Z'));
    await addSpend(client, a, 1.25, 3);
    await claimQueued(client, T0, 'w1:1');
    await finishRun(client, a, 'done', undefined, T0, 'w1:1');
    const b = await start(readItems, new Date('2026-11-30T20:01:00Z'));
    await addSpend(client, b, 0.5, 1);
    await addSpend(client, b, 0.25, 1);
    const now = new Date('2026-11-30T21:00:00Z'); // 2026-12-01 01:00 local
    expect(await monthSpent(client, now, 240)).toBeCloseTo(0.75, 6);
    expect(await monthSpent(client, new Date('2026-11-30T12:00:00Z'), 240)).toBeCloseTo(1.25, 6);
    expect((await latestRun(client))?.modelCalls).toBe(2);
  });

  it('month spend is 0 with no runs', async () => {
    expect(await monthSpent(client, T0, 0)).toBe(0);
  });

  it('steps are read after an id, and a step state can change', async () => {
    const id = await start(readItems);
    const s1 = await appendStep(
      client,
      id,
      {
        itemKey: 'competitor:c-1',
        phase: 'read',
        kind: 'item_started',
        data: { index: 1 },
        state: 'in_progress',
      },
      T0,
    );
    const s2 = await appendStep(
      client,
      id,
      {
        itemKey: 'competitor:c-1',
        phase: 'read',
        kind: 'list_read',
        data: { found: 4 },
        state: 'done',
      },
      T0,
    );
    expect((await stepsAfter(client, id, 0)).map((s) => s.id)).toEqual([s1, s2]);
    expect((await stepsAfter(client, id, s1)).map((s) => s.id)).toEqual([s2]);
    await setStepState(client, s1, 'done', { index: 1, kept: 2 });
    const first = (await stepsAfter(client, id, 0))[0];
    expect(first?.state).toBe('done');
    expect(first?.data).toEqual({ index: 1, kept: 2 });
    await setStepState(client, s1, 'failed');
    expect((await stepsAfter(client, id, 0))[0]?.data).toEqual({ index: 1, kept: 2 });
  });

  it('recentRuns is newest first', async () => {
    const a = await start(readItems);
    await requestStop(client, a);
    const b = await start(readItems);
    expect((await recentRuns(client, 5)).map((r) => r.id)).toEqual([b, a]);
    expect(await recentRuns(client, 1)).toHaveLength(1);
  });

  it('a second outcome for an item already settled is a no-op (a retried report)', async () => {
    const id = await start(learnItems);
    expect(await markLearned(client, id, 'own-website', { kind: 'learned' }, T0)).toBe('learning');
    expect(await markLearned(client, id, 'own-website', { kind: 'failed', reason: 'x' }, T0)).toBe(
      'learning',
    );
    const steps = await stepsAfter(client, id, 0);
    expect(steps.map((s) => [s.itemKey, s.kind, s.state])).toEqual([
      ['own-website', 'learn_outcome', 'done'],
    ]);
    // The last item still moves the run on.
    expect(await markLearned(client, id, 'competitor:c-1', { kind: 'learned' }, T0)).toBe('queued');
  });

  it('no tab gets the learning lease of a run that is no longer learning', async () => {
    const id = await start(learnItems);
    expect(await claimLearningDriver(client, id, 'tab-a', T0)).toBe(true);
    await requestStop(client, id);
    expect(await claimLearningDriver(client, id, 'tab-a', T0)).toBe(false);
    const queued = await start(readItems);
    expect(await claimLearningDriver(client, queued, 'tab-a', T0)).toBe(false);
  });

  it('one tab at a time holds the learning lease for 5 seconds', async () => {
    const id = await start(learnItems);
    expect(await claimLearningDriver(client, id, 'tab-a', T0)).toBe(true);
    expect(await claimLearningDriver(client, id, 'tab-b', new Date(T0.getTime() + 3000))).toBe(
      false,
    );
    expect(await claimLearningDriver(client, id, 'tab-a', new Date(T0.getTime() + 3000))).toBe(
      true,
    );
    // tab-a was last seen at +3 s; tab-b may take over after more than 5 s without a report
    expect(await claimLearningDriver(client, id, 'tab-b', new Date(T0.getTime() + 6000))).toBe(
      false,
    );
    expect(await claimLearningDriver(client, id, 'tab-b', new Date(T0.getTime() + 9000))).toBe(
      true,
    );
  });

  it('a second tab after 6 s of silence takes the lease', async () => {
    const id = await start(learnItems);
    await claimLearningDriver(client, id, 'tab-a', T0);
    expect(await claimLearningDriver(client, id, 'tab-b', new Date(T0.getTime() + 6000))).toBe(
      true,
    );
  });
});
