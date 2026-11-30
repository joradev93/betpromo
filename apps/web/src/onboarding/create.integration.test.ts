import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { saveTarget } from '../../../worker/src/targets.ts';
import { promoteFiles, stagedPath } from '../uploads/store.ts';
import type { CreateDeps } from './create.ts';
import { createProject } from './create.ts';
import { knownDomains } from './domain-status.ts';
import type { CreateInput } from './input.ts';

let client: pg.Client;
let drop: () => Promise<void>;
let dir: string;
const now = new Date('2026-12-01T10:00:00Z');

const TABLES = ['workspace', 'own_sources', 'scan_targets', 'competitor_learning'] as const;

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10d_create'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query(
    'TRUNCATE workspace, own_sources, competitor_learning, scan_targets, scan_jobs, site_manifests CASCADE',
  );
  dir = await mkdtemp(join(tmpdir(), 'betpromo-create-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function stage(): Promise<string> {
  const id = randomUUID();
  await mkdir(join(dir, 'staging'), { recursive: true });
  await writeFile(stagedPath(dir, id), 'Welcome bonus terms');
  return id;
}

function deps(overrides: Partial<CreateDeps> = {}): CreateDeps {
  let n = 0;
  return {
    uploadsDir: dir,
    saveTarget,
    promoteFiles,
    newId: () => `id-${String(++n)}`,
    now: () => now,
    ...overrides,
  };
}

function input(fileIds: string[], overrides: Partial<CreateInput> = {}): CreateInput {
  return {
    company: 'Acme Casino',
    region: 'United Kingdom',
    licences: ['UKGC', 'MGA'],
    products: ['casino', 'live_casino'],
    hasWebsite: true,
    promotionsUrl: 'https://acme.example/promotions',
    files: fileIds.map((id, i) => ({ id, name: `terms-${String(i + 1)}.pdf`, size: 1000 + i })),
    competitors: [
      { url: 'https://www.leovegas.com/promotions', domain: 'leovegas.com' },
      { url: 'https://casumo.com/en/promotions', domain: 'casumo.com' },
    ],
    competitorLimit: 3,
    ...overrides,
  };
}

async function count(table: string): Promise<number> {
  const { rows } = await client.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`);
  return Number(rows[0]?.n);
}

async function counts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of [...TABLES, 'scan_jobs']) out[t] = await count(t);
  return out;
}

describe('createProject', () => {
  it('writes the workspace, its sources, targets and learning rows in one go, and no scan job', async () => {
    const files = [await stage(), await stage()];

    expect(await createProject(client, input(files), deps())).toEqual({ ok: true });

    const ws = await client.query(
      'SELECT name, region, website, products, jurisdictions, competitor_limit, created_at FROM workspace',
    );
    expect(ws.rows).toEqual([
      {
        name: 'Acme Casino',
        region: 'United Kingdom',
        website: 'https://acme.example/promotions',
        products: ['casino', 'live_casino'],
        jurisdictions: ['UKGC', 'MGA'],
        competitor_limit: 3,
        created_at: now,
      },
    ]);

    const sources = await client.query(
      'SELECT kind, ref, name, size_bytes, added_at FROM own_sources ORDER BY kind DESC, name',
    );
    expect(sources.rows).toEqual([
      {
        kind: 'website',
        ref: 'https://acme.example/promotions',
        name: 'https://acme.example/promotions',
        size_bytes: null,
        added_at: now,
      },
      { kind: 'document', ref: files[0], name: 'terms-1.pdf', size_bytes: 1000, added_at: now },
      { kind: 'document', ref: files[1], name: 'terms-2.pdf', size_bytes: 1001, added_at: now },
    ]);

    const ids = await client.query<{ competitor_id: string }>(
      'SELECT competitor_id FROM scan_targets',
    );
    expect(ids.rows).toHaveLength(2);
    for (const row of ids.rows) expect(row.competitor_id).toMatch(/^c-id-\d+$/);
    const targets = await client.query(
      'SELECT domain, active_verticals, egress, enabled FROM scan_targets ORDER BY domain',
    );
    expect(targets.rows).toEqual([
      {
        domain: 'casumo.com',
        active_verticals: ['casino', 'live_casino', 'multi'],
        egress: { kind: 'direct' },
        enabled: true,
      },
      {
        domain: 'leovegas.com',
        active_verticals: ['casino', 'live_casino', 'multi'],
        egress: { kind: 'direct' },
        enabled: true,
      },
    ]);

    const learning = await client.query(
      `SELECT t.domain, l.url, l.last_failure, l.last_attempt_at
         FROM competitor_learning l JOIN scan_targets t USING (competitor_id) ORDER BY t.domain`,
    );
    expect(learning.rows).toEqual([
      {
        domain: 'casumo.com',
        url: 'https://casumo.com/en/promotions',
        last_failure: null,
        last_attempt_at: null,
      },
      {
        domain: 'leovegas.com',
        url: 'https://www.leovegas.com/promotions',
        last_failure: null,
        last_attempt_at: null,
      },
    ]);

    expect(await count('scan_jobs')).toBe(0);
    for (const id of files) {
      expect(existsSync(join(dir, id))).toBe(true);
      expect(existsSync(stagedPath(dir, id))).toBe(false);
    }
  });

  it('stores NULL as the website and no website source when no promotions URL is given', async () => {
    const withoutWebsite = input([], { hasWebsite: false });
    delete withoutWebsite.promotionsUrl;
    expect(await createProject(client, withoutWebsite, deps())).toEqual({
      ok: true,
    });
    expect((await client.query('SELECT website FROM workspace')).rows).toEqual([{ website: null }]);
    expect(await count('own_sources')).toBe(0);
  });

  it('ignores a promotions URL left in the draft when the operator chose no website', async () => {
    const declined = input([], { hasWebsite: false });
    expect(declined.promotionsUrl).toBe('https://acme.example/promotions');
    expect(await createProject(client, declined, deps())).toEqual({ ok: true });
    expect((await client.query('SELECT website FROM workspace')).rows).toEqual([{ website: null }]);
    expect(await count('own_sources')).toBe(0);
  });

  it('copies the competitor limit it was given into the workspace', async () => {
    await createProject(client, input([], { competitorLimit: 5 }), deps());
    expect((await client.query('SELECT competitor_limit FROM workspace')).rows).toEqual([
      { competitor_limit: 5 },
    ]);
  });

  it('refuses a second create and changes nothing (Review Focus 4)', async () => {
    expect(await createProject(client, input([await stage()]), deps())).toEqual({ ok: true });
    const before = await counts();
    const later = await stage();

    expect(
      await createProject(client, input([later]), deps({ newId: () => randomUUID() })),
    ).toEqual({ ok: false, message: 'A project already exists.' });

    expect(await counts()).toEqual(before);
    expect(existsSync(stagedPath(dir, later))).toBe(true);
  });

  it('lets only one of two simultaneous creates through (Review Focus 4)', async () => {
    const other = new pg.Client({
      host: client.host,
      port: client.port,
      database: client.database,
      user: client.user,
      password: client.password,
    });
    await other.connect();
    try {
      const results = await Promise.all([
        createProject(client, input([]), deps()),
        createProject(other, input([]), deps({ newId: () => randomUUID() })),
      ]);
      expect(results).toEqual(
        expect.arrayContaining([{ ok: true }, { ok: false, message: 'A project already exists.' }]),
      );
    } finally {
      await other.end();
    }
    expect(await count('workspace')).toBe(1);
    expect(await count('scan_targets')).toBe(2);
    expect(await count('competitor_learning')).toBe(2);
  });

  it('writes nothing and moves the files back to staging when a write fails', async () => {
    const files = [await stage(), await stage()];
    let calls = 0;
    const failing: CreateDeps['saveTarget'] = async (c, target, enabled) => {
      calls += 1;
      if (calls === 2) throw new Error('disk full');
      await saveTarget(c, target, enabled);
    };

    await expect(
      createProject(client, input(files), deps({ saveTarget: failing })),
    ).rejects.toThrow('disk full');

    expect(calls).toBe(2);
    for (const t of TABLES) expect(await count(t)).toBe(0);
    for (const id of files) {
      expect(existsSync(stagedPath(dir, id))).toBe(true);
      expect(existsSync(join(dir, id))).toBe(false);
    }
  });

  it('refuses with the file name when a staged file is missing, and writes nothing (Review Focus 5)', async () => {
    const present = await stage();
    const missing = randomUUID();
    const files = input([present, missing]);

    expect(await createProject(client, files, deps())).toEqual({
      ok: false,
      message: 'The file "terms-2.pdf" is no longer on the server. Remove it and upload it again.',
    });

    for (const t of TABLES) expect(await count(t)).toBe(0);
    expect(existsSync(stagedPath(dir, present))).toBe(true);
    expect(existsSync(join(dir, present))).toBe(false);
  });

  it('cleans staging files older than 3 days before it moves the chosen ones', async () => {
    const stale = await stage();
    const old = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000);
    await utimes(stagedPath(dir, stale), old, old);
    const fresh = await stage();
    await utimes(stagedPath(dir, fresh), now, now);

    expect(await createProject(client, input([fresh]), deps())).toEqual({ ok: true });

    expect(existsSync(stagedPath(dir, stale))).toBe(false);
    expect(existsSync(join(dir, fresh))).toBe(true);
  });
});

describe('knownDomains', () => {
  it('returns only the domains that have a site manifest', async () => {
    await client.query(
      `INSERT INTO site_manifests (domain, version, manifest, learned_at, updated_at)
       VALUES ('leovegas.com', 1, '{}'::jsonb, $1, $1)`,
      [now],
    );

    expect(await knownDomains(client, ['leovegas.com', 'casumo.com'])).toEqual(
      new Set(['leovegas.com']),
    );
    expect(await knownDomains(client, [])).toEqual(new Set());
  });
});
