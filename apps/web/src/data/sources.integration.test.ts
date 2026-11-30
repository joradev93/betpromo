import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { saveTarget } from '../../../worker/src/targets.ts';
import { loadSources } from './sources.ts';

let client: pg.Client;
let drop: () => Promise<void>;
const now = new Date('2026-12-01T10:00:00Z');

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10d_sources'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query('TRUNCATE workspace, own_sources, scan_targets, scan_runs CASCADE');
});

async function workspace(): Promise<void> {
  await client.query(
    `INSERT INTO workspace (id, name, region, website, products, jurisdictions, competitor_limit, created_at)
     VALUES ('default', 'Acme Casino', 'United Kingdom', 'https://acme.example/promotions', $1, '["UKGC"]', 3, $2)`,
    [JSON.stringify(['casino', 'live_casino']), now],
  );
}

async function competitor(id: string, domain: string): Promise<void> {
  await saveTarget(client, {
    competitor_id: id,
    domain,
    active_verticals: ['casino', 'live_casino', 'multi'],
    egress: { kind: 'direct' },
  });
}

async function scanRun(id: string, finishedAt: string, verticals?: unknown): Promise<void> {
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ($1, '2026-12-01', $2, $2, true, $3)`,
    [id, finishedAt, JSON.stringify(verticals === undefined ? {} : { verticals })],
  );
}

describe('loadSources', () => {
  it('no workspace: no rows', async () => {
    expect(await loadSources(client)).toEqual([]);
  });

  it('own website and document wait; a competitor with a scan run is read and has counts', async () => {
    await workspace();
    await client.query(
      `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at) VALUES
         ('s-web', 'website', 'https://acme.example/promotions', 'https://acme.example/promotions', NULL, $1),
         ('s-doc', 'document', 'f-1', 'q3-promos.pdf', 2048, $1)`,
      [now],
    );
    await competitor('c-1', 'leovegas.com');
    await scanRun('c-1', '2026-12-01T09:00:00Z', { by_vertical: { casino: 4 }, unknown: 1 });
    await scanRun('c-1', '2026-12-01T10:00:00Z', {
      by_vertical: { casino: 7, live_casino: 2 },
      unknown: 0,
    });
    const rows = await loadSources(client);
    expect(rows).toEqual([
      { name: 'https://acme.example/promotions', kind: 'website', status: 'waiting' },
      { name: 'q3-promos.pdf', kind: 'document', status: 'waiting' },
      {
        name: 'leovegas.com',
        kind: 'competitor',
        status: 'read',
        counts: { by_vertical: { casino: 7, live_casino: 2 }, unknown: 0 },
      },
    ]);
  });

  it('a competitor with no scan run waits; one whose run has no vertical counts is read without counts', async () => {
    await workspace();
    await competitor('c-1', 'casumo.com');
    await competitor('c-2', 'betway.com');
    await scanRun('c-2', '2026-12-01T10:00:00Z');
    expect(await loadSources(client)).toEqual([
      { name: 'betway.com', kind: 'competitor', status: 'read' },
      { name: 'casumo.com', kind: 'competitor', status: 'waiting' },
    ]);
  });
});
