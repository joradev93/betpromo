import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { saveTarget } from '../../../worker/src/targets.ts';
import {
  clearStoredFailure,
  countUnlearnedCompetitors,
  loadCapture,
  storeLearningFailure,
} from './capture.ts';

let client: pg.Client;
let drop: () => Promise<void>;
const now = new Date('2026-12-01T10:00:00Z');

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10d_capture'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query(
    'TRUNCATE workspace, own_sources, competitor_learning, scan_targets, scan_runs, site_manifests, competitor_promotions CASCADE',
  );
});

async function workspace(limit = 3): Promise<void> {
  await client.query(
    `INSERT INTO workspace (id, name, region, website, products, jurisdictions, competitor_limit, created_at)
     VALUES ('default', 'Acme Casino', 'United Kingdom', $1, $2, '["UKGC"]', $3, $4)`,
    ['https://acme.example/promotions', JSON.stringify(['casino', 'live_casino']), limit, now],
  );
}

async function competitor(id: string, domain: string, url?: string): Promise<void> {
  await saveTarget(client, {
    competitor_id: id,
    domain,
    active_verticals: ['casino', 'live_casino', 'multi'],
    egress: { kind: 'direct' },
  });
  if (url !== undefined) {
    await client.query('INSERT INTO competitor_learning (competitor_id, url) VALUES ($1, $2)', [
      id,
      url,
    ]);
  }
}

async function manifest(domain: string): Promise<void> {
  await client.query(
    `INSERT INTO site_manifests (domain, version, manifest, learned_at, updated_at)
     VALUES ($1, 1, '{}', $2, $2)`,
    [domain, now],
  );
}

async function scanRun(
  competitorId: string,
  finishedAt: string,
  verticals: unknown,
): Promise<void> {
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ($1, '2026-12-01', $2, $2, true, $3)`,
    [competitorId, finishedAt, JSON.stringify({ complete: true, verticals })],
  );
}

let recordId = 0;

/** One identity record; `verticals` are its components' verticals, absent for a list-only record. */
async function record(
  competitorId: string,
  verticals: string[] | undefined,
  status: 'active' | 'pending_removal' = 'active',
): Promise<void> {
  recordId += 1;
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ($1, $2, $3, $4, $4, $5, 0, '[]', '[]', '[]', '[]', $6)`,
    [
      `p-${String(recordId)}`,
      competitorId,
      status,
      now,
      `Promotion ${String(recordId)}`,
      verticals === undefined
        ? null
        : JSON.stringify({ components: verticals.map((vertical) => ({ vertical })) }),
    ],
  );
}

describe('loadCapture', () => {
  it('reads learned, new, failed and scanned competitors and the own sources', async () => {
    await workspace();
    await client.query(
      `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at) VALUES
         ('s-web', 'website', 'https://acme.example/promotions', 'https://acme.example/promotions', NULL, $1),
         ('s-doc', 'document', 'f-1', 'q3-promos.pdf', 2048, $1)`,
      [now],
    );
    await competitor('c-1', 'leovegas.com', 'https://www.leovegas.com/promotions');
    await competitor('c-2', 'casumo.com', 'https://casumo.com/en/promotions');
    await competitor('c-3', 'betway.com', 'https://betway.com/promos');
    // An S10b-era competitor: no competitor_learning row, so no address to learn from.
    await competitor('c-4', 'unibet.com');
    await manifest('leovegas.com');
    await client.query(
      `UPDATE competitor_learning SET last_failure = 'Found no promotions on this page',
              last_attempt_at = $1 WHERE competitor_id = 'c-3'`,
      [now],
    );
    // The count is the active records in the operator's verticals, not the run's vertical counts.
    await scanRun('c-1', '2026-12-01T03:00:00Z', { by_vertical: { casino: 9 }, unknown: 9 });
    await record('c-1', ['multi']);
    await record('c-1', ['casino', 'live_casino']);
    await record('c-1', undefined); // seen only on a list: its vertical is unknown, it stays
    await record('c-1', ['casino'], 'pending_removal');
    await record('c-1', ['sports_betting']);

    expect(await loadCapture(client)).toEqual({
      competitors: [
        {
          id: 'c-3',
          domain: 'betway.com',
          url: 'https://betway.com/promos',
          learned: false,
          lastFailure: 'Found no promotions on this page',
        },
        {
          id: 'c-2',
          domain: 'casumo.com',
          url: 'https://casumo.com/en/promotions',
          learned: false,
        },
        {
          id: 'c-1',
          domain: 'leovegas.com',
          url: 'https://www.leovegas.com/promotions',
          learned: true,
          scan: { promotions: 3 },
        },
      ],
      sources: [
        { id: 's-web', kind: 'website', name: 'https://acme.example/promotions' },
        { id: 's-doc', kind: 'document', name: 'q3-promos.pdf' },
      ],
      hasWebsite: true,
      products: ['casino', 'live_casino'],
    });
  });

  it('one multi promotion over casino and live casino counts once', async () => {
    await workspace();
    await competitor('c-1', 'leovegas.com', 'https://www.leovegas.com/promotions');
    await scanRun('c-1', '2026-12-01T03:00:00Z', {
      by_vertical: { casino: 1, live_casino: 1 },
      unknown: 0,
    });
    await record('c-1', ['multi']);
    expect((await loadCapture(client)).competitors[0]?.scan).toEqual({ promotions: 1 });
  });

  it('does not count a list-only card the list files under another product', async () => {
    await workspace();
    await competitor('c-1', 'leovegas.com', 'https://www.leovegas.com/promotions');
    await scanRun('c-1', '2026-12-01T03:00:00Z', { by_vertical: { casino: 1 }, unknown: 0 });
    await record('c-1', ['casino']);
    // A sports card seen only on the list: not in the operator's products (CLAUDE.md rule 8).
    const url = 'https://www.leovegas.com/promotions/sport-boost';
    await client.query(
      `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
         position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
       VALUES ('p-sport', 'c-1', 'active', $1, $1, 'Sport boost', 1, $2, '[]', '[]', '[]', NULL)`,
      [now, JSON.stringify([{ kind: 'page_url', value: url }])],
    );
    await client.query(
      `INSERT INTO competitor_pages (competitor_id, url, position, text_hash, observations)
       VALUES ('c-1', 'https://www.leovegas.com/promotions', 0, 'h', $1)`,
      [
        JSON.stringify([
          { kind: 'listed', listed: { name: 'Sport boost', url, vertical: 'sports' } },
        ]),
      ],
    );
    expect((await loadCapture(client)).competitors[0]?.scan).toEqual({ promotions: 1 });
  });

  it('records without a scan run show no scan; a run with no records shows 0', async () => {
    await workspace();
    await competitor('c-1', 'a.com', 'https://a.com/p');
    await competitor('c-2', 'b.com', 'https://b.com/p');
    await record('c-1', ['casino']);
    await scanRun('c-2', '2026-12-01T03:00:00Z', { by_vertical: {}, unknown: 0 });
    const [a, b] = (await loadCapture(client)).competitors;
    expect(a).not.toHaveProperty('scan');
    expect(b?.scan).toEqual({ promotions: 0 });
  });

  it('a competitor without a learning row has no url (LEFT JOIN)', async () => {
    await workspace();
    await competitor('c-4', 'unibet.com');
    expect((await loadCapture(client)).competitors).toEqual([
      { id: 'c-4', domain: 'unibet.com', learned: false },
    ]);
  });

  it('reads at most the workspace competitor limit, enabled targets only', async () => {
    await workspace(1);
    await competitor('c-1', 'b.com', 'https://b.com/p');
    await competitor('c-2', 'a.com', 'https://a.com/p');
    await saveTarget(
      client,
      {
        competitor_id: 'c-0',
        domain: '0.com',
        active_verticals: ['casino'],
        egress: { kind: 'direct' },
      },
      false,
    );
    expect((await loadCapture(client)).competitors.map((c) => c.domain)).toEqual(['a.com']);
  });

  it('no website and no files: no sources, hasWebsite false', async () => {
    await workspace();
    await client.query(`UPDATE workspace SET website = NULL`);
    expect(await loadCapture(client)).toEqual({
      competitors: [],
      sources: [],
      hasWebsite: false,
      products: ['casino', 'live_casino'],
    });
  });

  it('no workspace: nothing to show', async () => {
    expect(await loadCapture(client)).toEqual({
      competitors: [],
      sources: [],
      hasWebsite: false,
      products: [],
    });
  });
});

describe('countUnlearnedCompetitors (the dashboard line to /scan)', () => {
  it('counts the enabled competitors whose domain has no manifest, failed ones included', async () => {
    await workspace();
    await competitor('c-1', 'learned.com', 'https://learned.com/p');
    await competitor('c-2', 'new.com', 'https://new.com/p');
    await competitor('c-3', 'failed.com', 'https://failed.com/p');
    await manifest('learned.com');
    await storeLearningFailure(client, 'c-3', 'Found no promotions on this page', now);
    expect(await countUnlearnedCompetitors(client, 3, ['casino', 'live_casino'])).toBe(2);
    await manifest('new.com');
    await manifest('failed.com');
    expect(await countUnlearnedCompetitors(client, 3, ['casino', 'live_casino'])).toBe(0);
  });

  it('is 0 with no competitors', async () => {
    await workspace();
    expect(await countUnlearnedCompetitors(client, 3, ['casino', 'live_casino'])).toBe(0);
  });

  it('reads the competitors the screens list: enabled, within the limit', async () => {
    await workspace(1);
    await competitor('c-1', 'b.com', 'https://b.com/p');
    await competitor('c-2', 'a.com', 'https://a.com/p');
    await manifest('a.com');
    await saveTarget(
      client,
      {
        competitor_id: 'c-0',
        domain: '0.com',
        active_verticals: ['casino'],
        egress: { kind: 'direct' },
      },
      false,
    );
    // a.com is the one listed (limit 1, by domain); b.com is past the limit, 0.com disabled.
    expect(await countUnlearnedCompetitors(client, 1, ['casino', 'live_casino'])).toBe(0);
    expect(await countUnlearnedCompetitors(client, 2, ['casino', 'live_casino'])).toBe(1);
  });
});

describe('learning failures', () => {
  it('record then clear round-trips; clear keeps the attempt time', async () => {
    await workspace();
    await competitor('c-1', 'leovegas.com', 'https://www.leovegas.com/promotions');

    expect(await storeLearningFailure(client, 'c-1', 'The site took too long to answer', now)).toBe(
      true,
    );
    let row = await client.query(
      'SELECT url, last_failure, last_attempt_at FROM competitor_learning',
    );
    expect(row.rows).toEqual([
      {
        url: 'https://www.leovegas.com/promotions',
        last_failure: 'The site took too long to answer',
        last_attempt_at: now,
      },
    ]);
    expect((await loadCapture(client)).competitors[0]?.lastFailure).toBe(
      'The site took too long to answer',
    );

    expect(await clearStoredFailure(client, 'c-1')).toBe(true);
    row = await client.query('SELECT url, last_failure, last_attempt_at FROM competitor_learning');
    expect(row.rows).toEqual([
      { url: 'https://www.leovegas.com/promotions', last_failure: null, last_attempt_at: now },
    ]);
    expect((await loadCapture(client)).competitors[0]).not.toHaveProperty('lastFailure');
  });

  it('refuses a competitor id with no learning row and writes nothing', async () => {
    await workspace();
    await competitor('c-4', 'unibet.com');
    expect(await storeLearningFailure(client, 'c-4', 'x', now)).toBe(false);
    expect(await storeLearningFailure(client, 'nope', 'x', now)).toBe(false);
    expect(await clearStoredFailure(client, 'nope')).toBe(false);
    const { rows } = await client.query('SELECT count(*)::int AS n FROM competitor_learning');
    expect(rows[0]).toEqual({ n: 0 });
  });
});
