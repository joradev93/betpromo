import type { Anchor, LogicQuestion, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { loadCompareView } from './compare-view.ts';
import { loadCompetitorDetail } from './competitors.ts';
import { loadComparison } from './coverage.ts';
import type { Workspace } from './workspace.ts';
import { loadWorkspace } from './workspace.ts';

const NOW = new Date('2026-12-01T12:00:00.000Z');

type Answers = Partial<Record<LogicQuestion, string>>;

function promo(name: string, vertical: Vertical, answers: Answers) {
  return parsePromotion({
    name,
    raw_text: [name, 'Offer terms.', Object.values(answers).join(' ')].join('\n'),
    components: [
      {
        vertical,
        logic: Object.fromEntries(
          Object.entries(answers).map(([q, value]) => [q, { value, evidence: value }]),
        ),
      },
    ],
  });
}

const deposit = (form: string): Answers => ({
  attaches_to: 'deposit',
  effect: 'deposit_match',
  reward_form: form,
});

function fail(): never {
  throw new Error('expected a value');
}

let client: Client;
let drop: () => Promise<void>;
let workspace: Workspace;

async function record(
  id: string,
  competitorId: string,
  status: 'active' | 'pending_removal',
  name: string,
  anchors: readonly Anchor[],
  promotion: unknown,
): Promise<void> {
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ($1, $2, $3, now(), now(), $4, 0, $5, '[]', $6, '[]', $7)`,
    [
      id,
      competitorId,
      status,
      name,
      JSON.stringify(anchors),
      JSON.stringify([name]),
      promotion === null ? null : JSON.stringify(promotion),
    ],
  );
}

async function page(
  competitorId: string,
  url: string,
  position: number,
  observations: unknown[],
): Promise<void> {
  await client.query(
    `INSERT INTO competitor_pages (competitor_id, url, position, text_hash, observations)
     VALUES ($1, $2, $3, $2, $4)`,
    [competitorId, url, position, JSON.stringify(observations)],
  );
}

async function own(id: string, source: 'website' | 'document', sourceRef: string, form: string) {
  await client.query(
    `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
     VALUES ($1, $2, $3, $4, now(), now())`,
    [id, source, sourceRef, JSON.stringify(promo(`Own ${id}`, 'casino', deposit(form)))],
  );
}

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10c_compare_view'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '["UKGC"]', now())`,
  );
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ('c-alpha', 'alpha.example', '["casino"]')`,
  );
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ('c-alpha', '2026-12-01', $1, $1, true, $2)`,
    [
      new Date(NOW.getTime() - 3_600_000).toISOString(),
      JSON.stringify({ verticals: { by_vertical: { casino: 3 }, unknown: 0 } }),
    ],
  );
  // Read from its own page.
  await record(
    'p-page',
    'c-alpha',
    'active',
    'Welcome',
    [{ kind: 'page_url', value: 'https://alpha.example/promo/welcome' }],
    promo('Welcome', 'casino', deposit('bonus')),
  );
  // Read from a page with several promotions: no page anchor.
  await record(
    'p-shared',
    'c-alpha',
    'active',
    'Reload',
    [],
    promo('Reload', 'casino', deposit('bonus')),
  );
  // Not seen in the last scan: not compared, so never behind a mark.
  await record(
    'p-gone',
    'c-alpha',
    'pending_removal',
    'Gone',
    [],
    promo('Gone', 'casino', deposit('cash')),
  );
  await page('c-alpha', 'https://alpha.example/promotions', 0, [
    { kind: 'listed', listed: { name: 'Welcome', url: 'https://alpha.example/promo/welcome' } },
  ]);
  // A second list: which list a promotion no page names was on is not known.
  await page('c-alpha', 'https://alpha.example/live', 2, [
    { kind: 'listed', listed: { name: 'Live only' } },
  ]);
  await page('c-alpha', 'https://alpha.example/weekly', 1, [
    { kind: 'parsed', promotion: promo('Reload', 'casino', deposit('bonus')) },
    { kind: 'parsed', promotion: promo('Other', 'casino', deposit('cash')) },
  ]);

  // The operator's website and a document.
  await client.query(
    `INSERT INTO own_sources (id, kind, ref, name, added_at) VALUES
       ('src-web', 'website', 'https://operator.example/promotions', 'operator.example', now()),
       ('src-doc', 'document', 'stored-file.pdf', 'Promotions.pdf', now())`,
  );
  await own('own-web', 'website', 'src-web', 'bonus');
  await own('own-site', 'website', 'src-web', 'bonus');
  await own('own-doc', 'document', 'src-doc', 'bonus');
  // The website reading's identity record of own-web: its own page is known.
  await record(
    'own-web',
    'own-website',
    'active',
    'Own own-web',
    [{ kind: 'page_url', value: 'https://operator.example/promo/welcome' }],
    promo('Own own-web', 'casino', deposit('bonus')),
  );
  workspace = (await loadWorkspace(client)) ?? fail();
});

afterAll(async () => {
  await drop();
});

describe('loadCompetitorDetail', () => {
  it('gives each record the page a scan read it from, and only that', async () => {
    const detail = await loadCompetitorDetail(client, 'c-alpha', workspace.verticals);
    expect(detail.sources).toEqual({
      'p-page': 'https://alpha.example/promo/welcome',
      'p-shared': 'https://alpha.example/weekly',
      // No stored page names p-gone and the site has two lists: no link, never a guess.
    });
  });
});

describe('loadCompareView', () => {
  it('names the promotions behind each covered cell', async () => {
    const view = await loadCompareView(client, workspace, NOW);
    const table = view.result.tables.find((t) => t.vertical === 'casino') ?? fail();
    const bonus = table.lines.find((l) => l.key === 'deposit_offer:bonus') ?? fail();
    expect(bonus.cells).toEqual({ you: 'covered', 'c-alpha': 'covered' });
    expect(bonus.promotionIds).toEqual({
      you: ['own-doc', 'own-site', 'own-web'],
      'c-alpha': ['p-page', 'p-shared'],
    });
  });

  it('gives the drawer every promotion behind a mark, with its source page', async () => {
    const view = await loadCompareView(client, workspace, NOW);
    const theirs = view.promotions['c-alpha'] ?? fail();
    expect(Object.keys(theirs).sort()).toEqual(['p-page', 'p-shared']);
    expect(theirs['p-page']).toMatchObject({
      id: 'p-page',
      name: 'Welcome',
      status: 'active',
      sourceUrl: 'https://alpha.example/promo/welcome',
    });
    expect(theirs['p-page']?.promotion.name).toBe('Welcome');
    expect(theirs['p-shared']?.sourceUrl).toBe('https://alpha.example/weekly');
  });

  it('links your own promotions only to a page the website reading read', async () => {
    const view = await loadCompareView(client, workspace, NOW);
    const yours = view.promotions['you'] ?? fail();
    expect(yours['own-web']?.sourceUrl).toBe('https://operator.example/promo/welcome');
    // Not read by a scan: the address you typed is not the promotion's page.
    expect(yours['own-site']).toBeDefined();
    expect(yours['own-site']).not.toHaveProperty('sourceUrl');
    // A document is no web page: no link.
    expect(yours['own-doc']).toBeDefined();
    expect(yours['own-doc']).not.toHaveProperty('sourceUrl');
    // Your own promotions carry no scan status.
    expect(yours['own-web']).not.toHaveProperty('status');
  });
});

describe('one comparison for every screen', () => {
  it('gives the dashboard the comparison /compare shows', async () => {
    const view = await loadCompareView(client, workspace, NOW);
    expect(await loadComparison(client, workspace, NOW)).toEqual(view.result);
  });

  it('returns the competitors it compared, so the screen need not load them again', async () => {
    const view = await loadCompareView(client, workspace, NOW);
    expect(view.competitors.map((c) => [c.id, c.domain])).toEqual([['c-alpha', 'alpha.example']]);
  });
});
