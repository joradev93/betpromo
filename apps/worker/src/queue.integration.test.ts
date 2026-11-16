import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { STALE_CLAIM_MS, claimDue, enqueueNight, finishJob, recoverStale } from './queue.ts';
import { nightPlan } from './schedule.ts';
import { freshDatabase } from './test/db.ts';

let db: { client: pg.Client; drop(): Promise<void> };
beforeAll(async () => {
  db = await freshDatabase('betpromo_s08_queue');
});
afterAll(async () => {
  await db.drop();
});
beforeEach(async () => {
  await db.client.query('TRUNCATE scan_jobs');
});

const NIGHT = '2026-11-16';
const plan = nightPlan(NIGHT, ['comp-a', 'comp-b'], 0); // 02:00Z and 03:30Z

async function statusOf(competitor: string): Promise<string> {
  const { rows } = await db.client.query<{ status: string }>(
    'SELECT status FROM scan_jobs WHERE competitor_id = $1',
    [competitor],
  );
  return rows[0]?.status ?? '(none)';
}

describe('nightly job queue', () => {
  it('enqueues one job per competitor per night, however often it is asked', async () => {
    expect(await enqueueNight(db.client, NIGHT, plan)).toBe(2);
    expect(await enqueueNight(db.client, NIGHT, plan)).toBe(0);
    const { rows } = await db.client.query('SELECT count(*)::int AS n FROM scan_jobs');
    expect(rows[0]).toEqual({ n: 2 });
  });

  it('claims a job only once its start time has come, oldest first, and only once', async () => {
    await enqueueNight(db.client, NIGHT, plan);
    expect(await claimDue(db.client, '2026-11-16T01:59:59.000Z')).toBeUndefined();
    expect(await claimDue(db.client, '2026-11-16T04:00:00.000Z')).toEqual(
      expect.objectContaining({ competitor_id: 'comp-a', night: NIGHT }),
    );
    expect(await statusOf('comp-a')).toBe('running');
    expect(await claimDue(db.client, '2026-11-16T04:00:00.000Z')).toEqual(
      expect.objectContaining({ competitor_id: 'comp-b' }),
    );
    expect(await claimDue(db.client, '2026-11-16T04:00:00.000Z')).toBeUndefined();
  });

  it('finishes a job as done or failed with its error', async () => {
    await enqueueNight(db.client, NIGHT, plan);
    const a = await claimDue(db.client, '2026-11-16T05:00:00.000Z');
    const b = await claimDue(db.client, '2026-11-16T05:00:00.000Z');
    await finishJob(db.client, a?.id ?? -1, { ok: true });
    await finishJob(db.client, b?.id ?? -1, { ok: false, error: 'no manifest for x.test' });
    expect(await statusOf('comp-a')).toBe('done');
    expect(await statusOf('comp-b')).toBe('failed');
    const { rows } = await db.client.query<{ error: string | null }>(
      "SELECT error FROM scan_jobs WHERE competitor_id = 'comp-b'",
    );
    expect(rows[0]?.error).toBe('no manifest for x.test');
  });

  it('re-queues a job left running by a worker that died, and only a stale one', async () => {
    expect(STALE_CLAIM_MS).toBe(2 * 60 * 60 * 1000);
    await enqueueNight(db.client, NIGHT, plan);
    await claimDue(db.client, '2026-11-16T02:00:00.000Z'); // comp-a, claimed at 02:00
    await claimDue(db.client, '2026-11-16T04:00:00.000Z'); // comp-b, claimed at 04:00
    // At 05:00 comp-a was claimed 3 h ago (stale), comp-b 1 h ago (still running).
    expect(await recoverStale(db.client, '2026-11-16T05:00:00.000Z')).toBe(1);
    expect(await statusOf('comp-a')).toBe('queued');
    expect(await statusOf('comp-b')).toBe('running');
    expect(await claimDue(db.client, '2026-11-16T05:00:00.000Z')).toEqual(
      expect.objectContaining({ competitor_id: 'comp-a' }),
    );
  });
});
