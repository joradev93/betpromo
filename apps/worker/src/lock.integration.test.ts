/**
 * S10f §6.5: one competitor is scanned by one session at a time (manual run or night run), with a
 * Postgres advisory lock. Real Postgres, two sessions.
 */
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withCompetitorLock } from './lock.ts';
import { freshDatabase } from './test/db.ts';

let db: { client: pg.Client; connect(): Promise<pg.Client>; drop(): Promise<void> };
let other: pg.Client;
beforeAll(async () => {
  db = await freshDatabase('betpromo_s10f_lock');
  other = await db.connect();
});
afterAll(async () => {
  await other.end();
  await db.drop();
});

describe('withCompetitorLock', () => {
  it('a busy competitor lock refuses a second scan', async () => {
    let inner: unknown;
    let ran = false;
    const outer = await withCompetitorLock(db.client, 'c1', async () => {
      inner = await withCompetitorLock(other, 'c1', () => {
        ran = true;
        return Promise.resolve('second');
      });
      return 'first';
    });
    expect(outer).toEqual({ ok: true, value: 'first' });
    expect(inner).toEqual({ ok: false, busy: true });
    expect(ran).toBe(false);
  });

  it('another competitor is not blocked', async () => {
    const outer = await withCompetitorLock(db.client, 'c1', () =>
      withCompetitorLock(other, 'c2', () => Promise.resolve('c2 scanned')),
    );
    expect(outer).toEqual({ ok: true, value: { ok: true, value: 'c2 scanned' } });
  });

  it('the lock is released after the scan, also when the scan throws', async () => {
    await expect(
      withCompetitorLock(db.client, 'c1', () => Promise.reject(new Error('scan crashed'))),
    ).rejects.toThrow('scan crashed');
    expect(await withCompetitorLock(other, 'c1', () => Promise.resolve(1))).toEqual({
      ok: true,
      value: 1,
    });
    // No advisory lock is left on either session.
    const held = await db.client.query(
      `SELECT 1 FROM pg_locks
        WHERE locktype = 'advisory'
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    );
    expect(held.rows).toEqual([]);
  });

  it("uses the key hashtext('scan:' || competitor_id)", async () => {
    await other.query(`SELECT pg_advisory_lock(hashtext('scan:' || 'c9'))`);
    try {
      expect(await withCompetitorLock(db.client, 'c9', () => Promise.resolve(1))).toEqual({
        ok: false,
        busy: true,
      });
    } finally {
      await other.query(`SELECT pg_advisory_unlock(hashtext('scan:' || 'c9'))`);
    }
  });
});
