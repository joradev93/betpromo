import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, databaseUrl } from './config.ts';
import { loadMigrations, migrate } from './migrate.ts';

const TEST_DB = 'betpromo_s00_migrations';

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

async function recreateTestDatabase(): Promise<void> {
  await withAdmin(async (admin) => {
    await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${TEST_DB}`);
  });
}

async function userTables(client: pg.Client): Promise<string[]> {
  const { rows } = await client.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
     ORDER BY table_name`,
  );
  return rows.map((r) => r.table_name);
}

describe('database migrations', () => {
  let client: pg.Client;

  beforeEach(async () => {
    await recreateTestDatabase();
    client = new pg.Client({ connectionString: urlFor(TEST_DB) });
    await client.connect();
  });

  afterEach(async () => {
    await client.end();
  });

  afterAll(async () => {
    await withAdmin((admin) => admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`));
  });

  it('runs every migration on an empty database', async () => {
    expect(await userTables(client)).toEqual([]);

    const expected = loadMigrations(MIGRATIONS_DIR).map((m) => m.name);
    expect(expected.length).toBeGreaterThan(0);

    const result = await migrate(client, MIGRATIONS_DIR);

    expect(result.applied).toEqual(expected);
    expect(result.alreadyApplied).toEqual([]);

    const { rows } = await client.query<{ name: string }>(
      'SELECT name FROM schema_migrations ORDER BY name',
    );
    expect(rows.map((r) => r.name)).toEqual(expected);
  });

  it('is idempotent: a second run applies nothing and changes nothing', async () => {
    await migrate(client, MIGRATIONS_DIR);
    const tablesAfterFirst = await userTables(client);
    const { rows: historyAfterFirst } = await client.query(
      'SELECT name, checksum, applied_at FROM schema_migrations ORDER BY name',
    );

    const second = await migrate(client, MIGRATIONS_DIR);

    expect(second.applied).toEqual([]);
    expect(second.alreadyApplied).toEqual(loadMigrations(MIGRATIONS_DIR).map((m) => m.name));
    expect(await userTables(client)).toEqual(tablesAfterFirst);
    const { rows: historyAfterSecond } = await client.query(
      'SELECT name, checksum, applied_at FROM schema_migrations ORDER BY name',
    );
    expect(historyAfterSecond).toEqual(historyAfterFirst);
  });

  it('creates the data-screen tables with their constraints (0005)', async () => {
    await migrate(client, MIGRATIONS_DIR);

    const tables = await userTables(client);
    for (const t of ['workspace', 'own_promotions', 'promotion_changes', 'compliance_results']) {
      expect(tables).toContain(t);
    }

    await client.query(
      `INSERT INTO workspace (name, products, jurisdictions, created_at)
       VALUES ('Op', '["casino"]', '["UKGC"]', now())`,
    );
    await expect(
      client.query(
        `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
         VALUES ('other', 'Op2', '[]', '[]', now())`,
      ),
    ).rejects.toThrow(/check constraint/);

    await client.query(
      `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
       VALUES ('p1', 'website', 'https://example.test/p1', '{}', now(), now())`,
    );
    await client.query(
      `INSERT INTO compliance_results
         (promotion_id, observed_on, ruleset_version, jurisdictions, report, checked_at)
       VALUES ('p1', current_date, 'v1', '[]', '{}', now())`,
    );
    await client.query(`DELETE FROM own_promotions WHERE id = 'p1'`);
    const { rowCount } = await client.query(`SELECT 1 FROM compliance_results`);
    expect(rowCount).toBe(0);
  });

  it('creates the account and onboarding tables (0006)', async () => {
    await migrate(client, MIGRATIONS_DIR);

    const tables = await userTables(client);
    for (const t of ['users', 'sessions', 'own_sources', 'competitor_learning']) {
      expect(tables).toContain(t);
    }
    const { rows: cols } = await client.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_name = 'workspace' AND column_name = 'region'`,
    );
    expect(cols).toHaveLength(1);

    await client.query(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@b.test', 'x', now())`,
    );
    await expect(
      client.query(
        `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u2', 'a@b.test', 'x', now())`,
      ),
    ).rejects.toThrow(/unique/);

    await client.query(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
       VALUES ('h1', 'u1', now(), now() + interval '30 days')`,
    );
    await client.query(`DELETE FROM users WHERE id = 'u1'`);
    expect((await client.query('SELECT 1 FROM sessions')).rowCount).toBe(0);

    await client.query(`INSERT INTO scan_targets (competitor_id, domain, active_verticals)
                        VALUES ('c-1', 'leovegas.com', '["casino"]')`);
    await client.query(
      `INSERT INTO competitor_learning (competitor_id, url) VALUES ('c-1', 'https://leovegas.com/')`,
    );
    await client.query(`DELETE FROM scan_targets WHERE competitor_id = 'c-1'`);
    expect((await client.query('SELECT 1 FROM competitor_learning')).rowCount).toBe(0);
  });

  it('creates the manual scan tables (0007)', async () => {
    await migrate(client, MIGRATIONS_DIR);

    const tables = await userTables(client);
    for (const t of [
      'manual_scans',
      'manual_scan_items',
      'manual_scan_steps',
      'worker_heartbeat',
    ]) {
      expect(tables).toContain(t);
    }
    const columns = async (table: string): Promise<string[]> =>
      (
        await client.query<{ column_name: string }>(
          `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
          [table],
        )
      ).rows.map((r) => r.column_name);
    expect(await columns('manual_scans')).toEqual(
      expect.arrayContaining([
        'claimed_by',
        'driver_tab',
        'driver_seen_at',
        'stop_requested',
        'end_reason',
      ]),
    );
    expect(await columns('scan_runs')).toContain('manual_scan_id');
    expect(await columns('own_sources')).toEqual(
      expect.arrayContaining(['last_failure', 'last_attempt_at', 'read_at', 'read_sha256']),
    );

    const insert = (status: string) =>
      client.query(
        `INSERT INTO manual_scans (status, created_at, limits) VALUES ($1, now(), '{}')`,
        [status],
      );
    await insert('queued');
    await expect(insert('running')).rejects.toThrow(/manual_scans_one_active/);
    await expect(insert('bogus')).rejects.toThrow(/check constraint/);
    await insert('done');
  });

  it('creates the one-row generation limits table (0013)', async () => {
    await migrate(client, MIGRATIONS_DIR);
    expect(await userTables(client)).toContain('generation_limits');

    const insert = (columns: string, values: string) =>
      client.query(
        `INSERT INTO generation_limits (${columns}, updated_at) VALUES (${values}, now())`,
      );
    await insert(
      'min_wagering, max_wagering, max_bonus_amount, max_bonus_currency, max_match_percent, max_free_spins',
      '20, 35, 500, $$GBP$$, 100, 50',
    );
    // One row only.
    await expect(insert('id, min_wagering', `'other', 10`)).rejects.toThrow(/check constraint/);
    await expect(insert('min_wagering', '10')).rejects.toThrow(/duplicate key/);
    await client.query('DELETE FROM generation_limits');
    for (const [columns, values] of [
      ['min_wagering', '0'],
      ['max_free_spins', '-1'],
      ['max_bonus_amount', '100'],
      ['max_bonus_currency', `'GBP'`],
      ['max_bonus_amount, max_bonus_currency', `100, 'pounds'`],
      ['min_wagering, max_wagering', '40, 35'],
    ] as const) {
      await expect(insert(columns, values), `${columns} = ${values}`).rejects.toThrow(
        /check constraint/,
      );
    }
    await insert('max_wagering', '35');
  });

  it('adds the AI chat columns and the ai_calls table (0014)', async () => {
    await migrate(client, MIGRATIONS_DIR);
    expect(await userTables(client)).toContain('ai_calls');

    const { rows } = await client.query<{
      column_name: string;
      data_type: string;
      column_default: string | null;
    }>(
      `SELECT column_name, data_type, column_default FROM information_schema.columns
       WHERE table_name = 'generation_chat_messages'`,
    );
    const byName = new Map(rows.map((r) => [r.column_name, r]));
    expect(byName.get('steps')?.data_type).toBe('jsonb');
    expect(byName.get('thinking')?.data_type).toBe('text');
    expect(byName.get('drafts')?.data_type).toBe('jsonb');
    expect(byName.get('notices')?.data_type).toBe('jsonb');
    expect(byName.get('model')?.data_type).toBe('text');
    expect(byName.get('status')?.column_default).toContain('complete');

    await client.query(
      `INSERT INTO generation_batches (settings, created_at) VALUES ('{}', now())`,
    );
    await client.query(
      `INSERT INTO generated_promotions (batch_id, position, origin, promotion, reasons, created_at, updated_at)
       VALUES (1, 0, '{}', '{}', '{}', now(), now())`,
    );
    const message = (status?: string) =>
      client.query(
        `INSERT INTO generation_chat_messages (promotion_id, role, text, created_at${status ? ', status' : ''})
         VALUES (1, 'user', 'hi', now()${status ? `, '${status}'` : ''})`,
      );
    await message();
    const { rows: stored } = await client.query<{ status: string }>(
      'SELECT status FROM generation_chat_messages',
    );
    expect(stored[0]?.status).toBe('complete');
    await message('stopped');
    await message('failed');
    await expect(message('bogus')).rejects.toThrow(/check constraint/);

    const call = (feature: string, state: string) =>
      client.query(
        `INSERT INTO ai_calls (feature, promotion_id, at, model, state, cost_usd, worst_case)
         VALUES ($1, 1, now(), 'm', $2, 0.01, false)`,
        [feature, state],
      );
    await call('generation_chat', 'reserved');
    await call('generation_chat', 'settled');
    await expect(call('scan', 'settled')).rejects.toThrow(/check constraint/);
    await expect(call('generation_chat', 'other')).rejects.toThrow(/check constraint/);
    // Deleting the promotion keeps the call record.
    await client.query('DELETE FROM generated_promotions');
    const { rows: kept } = await client.query<{ promotion_id: string | null }>(
      'SELECT promotion_id FROM ai_calls',
    );
    expect(kept.map((r) => r.promotion_id)).toEqual([null, null]);
  });

  describe('with a scratch migrations directory', () => {
    let dir: string;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'betpromo-migrations-'));
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it('refuses to continue when an applied migration was edited', async () => {
      writeFileSync(join(dir, '0001_a.sql'), 'CREATE TABLE a (id int);');
      await migrate(client, dir);

      writeFileSync(join(dir, '0001_a.sql'), 'CREATE TABLE a (id bigint);');

      await expect(migrate(client, dir)).rejects.toThrow(/was changed after it was applied/);
    });

    it('rolls back a failing migration and records nothing for it', async () => {
      writeFileSync(join(dir, '0001_ok.sql'), 'CREATE TABLE ok (id int);');
      writeFileSync(
        join(dir, '0002_broken.sql'),
        'CREATE TABLE half (id int); SELECT * FROM missing_table;',
      );

      await expect(migrate(client, dir)).rejects.toThrow(/0002_broken\.sql failed/);

      const { rows } = await client.query<{ name: string }>(
        'SELECT name FROM schema_migrations ORDER BY name',
      );
      expect(rows.map((r) => r.name)).toEqual(['0001_ok.sql']);
      expect(await userTables(client)).toEqual(['ok', 'schema_migrations']);
    });
  });
});
