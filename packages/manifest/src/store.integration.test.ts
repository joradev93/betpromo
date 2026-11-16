import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, databaseUrl } from '../../../db/config.ts';
import { migrate } from '../../../db/migrate.ts';
import { sampleManifest } from '../test/sample.ts';
import { loadManifest, saveManifest } from './store.ts';

const TEST_DB = 'betpromo_s07_manifest';

function urlFor(database: string): string {
  const url = new URL(databaseUrl());
  url.pathname = `/${database}`;
  return url.toString();
}

async function withAdmin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const admin = new pg.Client({ connectionString: databaseUrl() });
  await admin.connect();
  try {
    return await fn(admin);
  } finally {
    await admin.end();
  }
}

describe('site_manifests store', () => {
  let client: pg.Client;

  beforeAll(async () => {
    await withAdmin(async (admin) => {
      await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${TEST_DB}`);
    });
    client = new pg.Client({ connectionString: urlFor(TEST_DB) });
    await client.connect();
    await migrate(client, MIGRATIONS_DIR);
  });

  afterAll(async () => {
    await client.end();
    await withAdmin((admin) => admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`));
  });

  it('loads what it saved', async () => {
    const m = sampleManifest();
    await saveManifest(client, m, '2026-11-16T10:05:00.000Z');
    expect(await loadManifest(client, 'vbet.am')).toEqual(m);
  });

  it('keeps one row per domain and replaces it on a new reconnaissance', async () => {
    const first = sampleManifest();
    const again = sampleManifest({ learned_at: '2026-11-17T09:00:00.000Z', log: ['again'] });
    await saveManifest(client, first, '2026-11-16T10:05:00.000Z');
    await saveManifest(client, again, '2026-11-17T09:01:00.000Z');
    const rows = await client.query(
      'SELECT count(*)::int AS n FROM site_manifests WHERE domain = $1',
      ['vbet.am'],
    );
    expect(rows.rows[0]).toEqual({ n: 1 });
    expect(await loadManifest(client, 'vbet.am')).toEqual(again);
  });

  it('says nothing for a domain never learned', async () => {
    expect(await loadManifest(client, 'never.example')).toBeUndefined();
  });
});
