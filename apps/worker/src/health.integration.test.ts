import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ResourceHealth } from './health.ts';
import { deleteHealth, loadHealth, saveHealth } from './health.ts';
import { freshDatabase } from './test/db.ts';

let db: { client: pg.Client; drop(): Promise<void> };
beforeAll(async () => {
  db = await freshDatabase('betpromo_s08_health');
});
afterAll(async () => {
  await db.drop();
});

const list: ResourceHealth = {
  domain: 'x.test',
  resource_id: 'list:all',
  state: 'needs_browser',
  tier_override: 'browser',
  manifest_learned_at: '2026-11-10T10:00:00.000Z',
  consecutive_failures: 0,
  last_ok_at: '2026-11-16T02:00:00.000Z',
};
const items: ResourceHealth = {
  domain: 'x.test',
  resource_id: 'item:all',
  state: 'stale',
  manifest_learned_at: '2026-11-10T10:00:00.000Z',
  consecutive_failures: 2,
  last_error: 'HTTP 500',
};

describe('resource health store', () => {
  it('round-trips, omitting what was never set', async () => {
    await saveHealth(db.client, [list, items]);
    expect(await loadHealth(db.client, 'x.test')).toEqual([items, list]);
    expect(await loadHealth(db.client, 'other.test')).toEqual([]);
  });

  it('a second save replaces the row', async () => {
    await saveHealth(db.client, [{ ...items, state: 'working', consecutive_failures: 0 }]);
    const fixed: ResourceHealth = {
      domain: items.domain,
      resource_id: items.resource_id,
      state: items.state,
      manifest_learned_at: items.manifest_learned_at,
      consecutive_failures: items.consecutive_failures,
    };
    await saveHealth(db.client, [{ ...fixed, state: 'working', consecutive_failures: 0 }]);
    const rows = await loadHealth(db.client, 'x.test');
    expect(rows.find((r) => r.resource_id === 'item:all')).toEqual({
      ...fixed,
      state: 'working',
      consecutive_failures: 0,
    });
    expect(rows).toHaveLength(2);
  });

  it('deletes only the named rows of one domain', async () => {
    const other: ResourceHealth = { ...list, domain: 'y.test' };
    await saveHealth(db.client, [list, items, other]);
    await deleteHealth(db.client, 'x.test', ['item:all', 'list:gone']);
    expect((await loadHealth(db.client, 'x.test')).map((h) => h.resource_id)).toEqual(['list:all']);
    expect((await loadHealth(db.client, 'y.test')).map((h) => h.resource_id)).toEqual(['list:all']);
    await deleteHealth(db.client, 'x.test', []);
    expect(await loadHealth(db.client, 'x.test')).toHaveLength(1);
  });
});
