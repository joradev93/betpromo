/**
 * S10f §6.3 step 2: an uploaded document of the operator is read once into `own_promotions`
 * (source 'document'). Real Postgres, real files in a temporary uploads directory, a scripted
 * model client (never the real API).
 */
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { activeVerticals } from '@betpromo/domain';
import type { ModelClient, ModelReply, ModelRequest } from '@betpromo/parser';
import { ITEM_PASSES } from '@betpromo/parser';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../test/db.ts';
import { ScanHalted } from './budget.ts';
import { readOwnDocument } from './own-documents.ts';

let db: { client: pg.Client; connect(): Promise<pg.Client>; drop(): Promise<void> };
let uploads: string;
const previousDir = process.env['BETPROMO_UPLOADS_DIR'];
beforeAll(async () => {
  db = await freshDatabase('betpromo_s10f_own_documents');
  uploads = await mkdtemp(join(tmpdir(), 'betpromo-own-documents-'));
  process.env['BETPROMO_UPLOADS_DIR'] = uploads;
});
afterAll(async () => {
  if (previousDir === undefined) delete process.env['BETPROMO_UPLOADS_DIR'];
  else process.env['BETPROMO_UPLOADS_DIR'] = previousDir;
  await rm(uploads, { recursive: true, force: true });
  await db.drop();
});
beforeEach(async () => {
  await db.client.query('TRUNCATE own_promotions, own_sources CASCADE');
});

const verticals = activeVerticals(['casino']);
const ADDED_AT = '2026-11-28T15:30:00.000Z';
const NOW = new Date('2026-11-30T10:00:00.000Z');
const enc = new TextEncoder();
const CSV =
  'Name,Product,Free spins,Wagering\nSpins Friday,Casino,50,35x\nReload Monday,Casino,20,30x\n';

/** A model client that must not be called. */
const noModel: ModelClient & { calls: number } = {
  calls: 0,
  complete() {
    noModel.calls += 1;
    return Promise.reject(new Error('the model must not be called for a spreadsheet'));
  },
};

/** A scripted model client: the same reply to every call, recording the requests. */
function scripted(reply: ModelReply): ModelClient & { requests: ModelRequest[] } {
  const requests: ModelRequest[] = [];
  return {
    requests,
    complete(req) {
      requests.push(req);
      return Promise.resolve(reply);
    },
  };
}

const notStated = Object.fromEntries(
  ['attaches_to', 'earned_when', 'effect', 'reward_form'].map((q) => [
    q,
    { value: 'not_stated', evidence: '' },
  ]),
);

const welcomeReply: ModelReply = {
  ok: true,
  text: JSON.stringify({
    promotions: [
      {
        name: 'Welcome Bonus',
        raw_lines: [{ from: 1, to: 2 }],
        promotion_fields: '{}',
        components: [{ vertical: 'casino', ...notStated, fields: '{}' }],
      },
    ],
  }),
  stopReason: 'end_turn',
  usage: { input_tokens: 100, output_tokens: 50 },
};

async function upload(
  id: string,
  name: string,
  content: string | Uint8Array,
): Promise<{ id: string; ref: string; name: string; addedAt: string }> {
  const ref = `file-${id}`;
  const bytes = typeof content === 'string' ? enc.encode(content) : content;
  await writeFile(join(uploads, ref), bytes);
  await db.client.query(
    `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at)
     VALUES ($1, 'document', $2, $3, $4, $5)`,
    [id, ref, name, bytes.length, ADDED_AT],
  );
  return { id, ref, name, addedAt: ADDED_AT };
}

async function documentRows(): Promise<{ id: string; source_ref: string; name: string }[]> {
  const { rows } = await db.client.query<{ id: string; source_ref: string; name: string }>(
    `SELECT id, source_ref, promotion->>'name' AS name FROM own_promotions
      WHERE source = 'document' ORDER BY name`,
  );
  return rows;
}

async function sourceRow(
  id: string,
): Promise<{ read_at: Date | null; read_sha256: string | null }> {
  const { rows } = await db.client.query<{ read_at: Date | null; read_sha256: string | null }>(
    'SELECT read_at, read_sha256 FROM own_sources WHERE id = $1',
    [id],
  );
  const row = rows[0];
  if (row === undefined) throw new Error(`no own source ${id}`);
  return row;
}

describe('readOwnDocument', () => {
  it('a CSV document is read once', async () => {
    const source = await upload('s-csv', 'promos.csv', CSV);
    const first = await readOwnDocument(db.client, source, { client: noModel, verticals }, NOW);
    expect(first).toEqual({ kind: 'read', promotions: 2 });
    const rows = await documentRows();
    expect(rows.map((r) => [r.name, r.source_ref])).toEqual([
      ['Reload Monday', 's-csv'],
      ['Spins Friday', 's-csv'],
    ]);
    for (const r of rows) expect(r.id).toMatch(/^doc-[0-9a-f-]{36}$/);
    expect(await sourceRow('s-csv')).toEqual({
      read_at: NOW,
      read_sha256: createHash('sha256').update(CSV).digest('hex'),
    });

    const later = new Date('2026-12-01T09:00:00.000Z');
    const second = await readOwnDocument(db.client, source, { client: noModel, verticals }, later);
    expect(second).toEqual({ kind: 'already_read', readAt: NOW.toISOString() });
    expect(await documentRows()).toEqual(rows);
    expect(await sourceRow('s-csv')).toMatchObject({ read_at: NOW });
    expect(noModel.calls).toBe(0);
  });

  it('a TXT document uses the model client and stores its promotions', async () => {
    const source = await upload('s-txt', 'offers.txt', 'Welcome Bonus\n100% match up to 50\n');
    const model = scripted(welcomeReply);
    const out = await readOwnDocument(db.client, source, { client: model, verticals }, NOW);
    expect(out).toEqual({ kind: 'read', promotions: 1 });
    expect(model.requests).toHaveLength(ITEM_PASSES);
    // The upload date is the capture date, never the clock.
    expect(model.requests[0]?.user).toContain('Captured on: 2026-11-28');
    const rows = await documentRows();
    expect(rows.map((r) => [r.name, r.source_ref])).toEqual([['Welcome Bonus', 's-txt']]);
    const stored = await db.client.query<{ raw_text: string }>(
      `SELECT promotion->>'raw_text' AS raw_text FROM own_promotions`,
    );
    expect(stored.rows).toEqual([{ raw_text: 'Welcome Bonus\n100% match up to 50' }]);
    expect((await sourceRow('s-txt')).read_at).toEqual(NOW);
  });

  it('a failed document read stores nothing and keeps read_at NULL', async () => {
    const source = await upload('s-empty', 'empty.csv', 'Name,Product\n');
    const out = await readOwnDocument(db.client, source, { client: noModel, verticals }, NOW);
    expect(out).toEqual({ kind: 'failed', reason: 'no promotion rows below the header' });
    expect(await documentRows()).toEqual([]);
    expect(await sourceRow('s-empty')).toEqual({ read_at: null, read_sha256: null });
  });

  it('a missing uploaded file is a failed read that stores nothing', async () => {
    const source = await upload('s-gone', 'gone.csv', CSV);
    await rm(join(uploads, source.ref));
    const out = await readOwnDocument(db.client, source, { client: noModel, verticals }, NOW);
    expect(out).toEqual({ kind: 'failed', reason: 'the uploaded file is missing' });
    expect(await documentRows()).toEqual([]);
    expect(await sourceRow('s-gone')).toEqual({ read_at: null, read_sha256: null });
  });

  it('a limit reached during the read halts it and stores nothing', async () => {
    const source = await upload('s-halt', 'offers.txt', 'Welcome Bonus\n100% match up to 50\n');
    const halting: ModelClient = {
      complete: () => Promise.reject(new ScanHalted('run_limit')),
    };
    const out = await readOwnDocument(db.client, source, { client: halting, verticals }, NOW);
    expect(out).toEqual({ kind: 'halted', reason: 'run_limit' });
    expect(await documentRows()).toEqual([]);
    expect(await sourceRow('s-halt')).toEqual({ read_at: null, read_sha256: null });
  });
});
