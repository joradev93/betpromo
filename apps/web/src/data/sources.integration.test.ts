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
  await client.query(
    'TRUNCATE workspace, own_sources, own_promotions, scan_targets, scan_runs, manual_scans CASCADE',
  );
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

  it('own sources once read: the promotion count stored for each, by source id (S10f)', async () => {
    await workspace();
    await client.query(
      `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at, read_at) VALUES
         ('s-web', 'website', 'https://acme.example/promotions', 'https://acme.example/promotions', NULL, $1, NULL),
         ('s-doc', 'document', 'f-1', 'q3-promos.pdf', 2048, $1, $1),
         ('s-doc2', 'document', 'f-2', 'empty.pdf', 2048, $1, $1),
         ('s-doc3', 'document', 'f-3', 'later.pdf', 2048, $1, NULL)`,
      [now],
    );
    const promo = JSON.stringify({ name: 'x', components: [] });
    await client.query(
      `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at) VALUES
         ('p-1', 'website', 's-web', $1, $2, $2),
         ('p-2', 'website', 's-web', $1, $2, $2),
         ('doc-1', 'document', 's-doc', $1, $2, $2)`,
      [promo, now],
    );
    // The website counts as read once a manual scan applied a reading of it.
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO manual_scans (status, created_at, limits) VALUES ('done', $1, '{}') RETURNING id`,
      [now],
    );
    await client.query(
      `INSERT INTO manual_scan_steps (run_id, item_key, phase, kind, data, state, at)
       VALUES ($1, 'own-website', 'read', 'scan_applied', '{"complete":true}', 'done', $2)`,
      [rows[0]?.id, now],
    );
    expect(await loadSources(client)).toEqual([
      // Same upload time: the website first, then the files by name (as loadCapture orders them).
      { name: 'https://acme.example/promotions', kind: 'website', status: 'read', promotions: 2 },
      { name: 'empty.pdf', kind: 'document', status: 'read', promotions: 0 },
      { name: 'later.pdf', kind: 'document', status: 'waiting' },
      { name: 'q3-promos.pdf', kind: 'document', status: 'read', promotions: 1 },
    ]);
  });

  it('a website no manual scan has read still waits', async () => {
    await workspace();
    await client.query(
      `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at) VALUES
         ('s-web', 'website', 'https://acme.example/promotions', 'https://acme.example/promotions', NULL, $1)`,
      [now],
    );
    expect(await loadSources(client)).toEqual([
      { name: 'https://acme.example/promotions', kind: 'website', status: 'waiting' },
    ]);
  });
});
