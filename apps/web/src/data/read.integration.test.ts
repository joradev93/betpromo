import type { LogicQuestion, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { loadActivity, changedPromotions } from './changes.ts';
import {
  countTracked,
  promotionScope,
  findCompetitorByDomain,
  loadCompetitorRecords,
  loadCompetitors,
} from './competitors.ts';
import { loadCompliance } from './compliance.ts';
import { loadComparison } from './coverage.ts';
import { loadOwnPromotions } from './own.ts';
import { hasHistory } from './rules.ts';
import type { Workspace } from './workspace.ts';
import { loadWorkspace } from './workspace.ts';

const NOW = new Date('2026-11-30T12:00:00.000Z');
const hoursAgo = (h: number): string => new Date(NOW.getTime() - h * 3_600_000).toISOString();

type Answers = Partial<Record<LogicQuestion, string>>;

/** One promotion from logic answers; each answer's evidence is its value word in raw_text. */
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

async function scanRun(
  competitorId: string,
  finishedAt: string,
  complete: boolean,
  verticals: unknown,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ($1, $2::timestamptz::date, $2, $2, $3, $4) RETURNING id`,
    [competitorId, finishedAt, complete, JSON.stringify({ verticals })],
  );
  return rows[0]?.id ?? fail();
}

async function record(
  id: string,
  competitorId: string,
  status: 'active' | 'pending_removal',
  promotion: unknown,
): Promise<void> {
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ($1, $2, $3, $4, $4, $1, 0, '[]', '[]', '[]', '[]', $5)`,
    [id, competitorId, status, hoursAgo(48), promotion === null ? null : JSON.stringify(promotion)],
  );
}

async function change(
  competitorId: string,
  scanRunId: string,
  recordedAt: string,
  diff: Record<string, unknown> & { promotion_id: string },
): Promise<void> {
  await client.query(
    `INSERT INTO promotion_changes
       (competitor_id, scan_run_id, night, promotion_id, name, diff, recorded_at)
     VALUES ($1, $2, $3::timestamptz::date, $4, $5, $6, $3)`,
    [competitorId, scanRunId, recordedAt, diff.promotion_id, `Name of ${diff.promotion_id}`, diff],
  );
}

const breachResult = {
  rule_id: 'UKGC-1',
  jurisdiction: 'UKGC',
  template: 'wagering_cap',
  severity: 'hard',
  text: 'Wagering at most 10x.',
  citation: { document: 'LCCP', url: 'https://example.org/lccp' },
  outcome: 'breach',
  detail: 'Wagering is 35x.',
};

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10b_read'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '["UKGC","MGA"]', now())`,
  );
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals) VALUES
       ('c-leo', 'leovegas.com', '["casino"]'),
       ('c-bet', 'bet365.com', '["casino"]'),
       ('c-cas', 'casumo.com', '["casino"]'),
       ('c-off', 'disabled.com', '["casino"]')`,
  );
  await client.query(`UPDATE scan_targets SET enabled = false WHERE competitor_id = 'c-off'`);

  // leovegas: two complete scans, casino present.
  await scanRun('c-leo', hoursAgo(26), true, { by_vertical: { casino: 3 }, unknown: 1 });
  const leoRun = await scanRun('c-leo', hoursAgo(2), true, {
    by_vertical: { casino: 2 },
    unknown: 1,
  });
  // bet365: its latest complete scan counted no casino and no unknown; a newer scan is incomplete.
  const betRun = await scanRun('c-bet', hoursAgo(26), true, {
    by_vertical: { casino: 0 },
    unknown: 0,
  });
  await scanRun('c-bet', hoursAgo(1), false, { by_vertical: { casino: 4 }, unknown: 0 });
  // casumo: never scanned.

  await record(
    'p-active',
    'c-leo',
    'active',
    promo('Turbo welcome', 'casino', deposit('free_spins')),
  );
  await record(
    'p-gone',
    'c-leo',
    'pending_removal',
    promo('Old reload', 'casino', deposit('cash')),
  );
  await record('p-list', 'c-leo', 'active', null);
  // Outside the workspace's verticals (casino): never counted or listed (CLAUDE.md rule 8).
  await record(
    'p-sports',
    'c-leo',
    'active',
    promo('Odds boost', 'sports', { attaches_to: 'selection', effect: 'better_odds' }),
  );
  // A multi component counts in every active vertical.
  await record('p-multi', 'c-bet', 'active', promo('Everywhere', 'multi', deposit('cash')));

  await change('c-leo', leoRun, hoursAgo(2), {
    kind: 'new',
    promotion_id: 'p-active',
    name: 'Spins',
  });
  await change('c-leo', leoRun, hoursAgo(2), {
    kind: 'changed',
    promotion_id: 'p-list',
    field: 'name',
    from: 'Turbo Start',
    to: 'Turbo Start!',
  });
  await change('c-leo', leoRun, hoursAgo(24 * 9), {
    kind: 'changed',
    promotion_id: 'p-gone',
    field: 'wagering_requirement',
    from: 35,
    to: 25,
  });

  // bet365 has one complete scan only: no history, so its logged change stays off the panel.
  await change('c-bet', betRun, hoursAgo(26), {
    kind: 'new',
    promotion_id: 'p-bet',
    name: 'Bet offer',
  });

  const own = promo('Mine', 'casino', deposit('bonus'));
  for (const id of ['own-old', 'own-current', 'own-unchecked']) {
    await client.query(
      `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
       VALUES ($1, 'website', 'https://acme.example/promos', $2, now(), now())`,
      [id, JSON.stringify(own)],
    );
  }
  const report = JSON.stringify({ results: [breachResult], coverage: [] });
  await client.query(
    `INSERT INTO compliance_results
       (promotion_id, observed_on, ruleset_version, jurisdictions, report, checked_at) VALUES
       ('own-old', '2026-11-29', 'v-old', '["UKGC","MGA"]', $1, now()),
       ('own-current', '2026-11-29', 'v-now', '["MGA","UKGC"]', $1, now())`,
    [report],
  );

  workspace = (await loadWorkspace(client)) ?? fail();
});

afterAll(async () => {
  await drop();
});

describe('loadWorkspace', () => {
  it('reads the single workspace row with its verticals, without multi', () => {
    expect(workspace).toEqual({
      name: 'Acme',
      products: ['casino'],
      verticals: ['casino'],
      jurisdictions: ['UKGC', 'MGA'],
      competitorLimit: 3,
    });
  });
});

describe('loadCompetitors', () => {
  it('lists enabled targets by domain, up to the limit', async () => {
    const competitors = await loadCompetitors(client, workspace, NOW);
    expect(competitors.map((c) => c.domain)).toEqual(['bet365.com', 'casumo.com', 'leovegas.com']);
  });

  it('takes presence from the latest complete scan even when a newer scan is incomplete', async () => {
    const competitors = await loadCompetitors(client, workspace, NOW);
    const bet = competitors.find((c) => c.id === 'c-bet') ?? fail();
    expect(bet).toEqual({
      id: 'c-bet',
      domain: 'bet365.com',
      presence: { casino: 'absent' },
      status: 'stale',
      lastScanAt: hoursAgo(1),
      completeScans: 1,
    });
  });

  it('reads an active and a never-scanned competitor', async () => {
    const competitors = await loadCompetitors(client, workspace, NOW);
    expect(competitors.find((c) => c.id === 'c-leo')).toEqual({
      id: 'c-leo',
      domain: 'leovegas.com',
      presence: { casino: 'present' },
      status: 'active',
      lastScanAt: hoursAgo(2),
      completeScans: 2,
    });
    expect(competitors.find((c) => c.id === 'c-cas')).toEqual({
      id: 'c-cas',
      domain: 'casumo.com',
      presence: { casino: 'not_scanned' },
      status: 'not_scanned',
      completeScans: 0,
    });
  });

  it('keeps to the workspace competitor limit', async () => {
    const two = await loadCompetitors(client, { ...workspace, competitorLimit: 2 }, NOW);
    expect(two.map((c) => c.domain)).toEqual(['bet365.com', 'casumo.com']);
  });
});

describe('findCompetitorByDomain', () => {
  it('finds a domain whatever its case', async () => {
    const found = await findCompetitorByDomain(client, 'LeoVegas.com', NOW);
    expect(found?.id).toBe('c-leo');
  });

  it('finds nothing for an unknown or disabled domain', async () => {
    expect(await findCompetitorByDomain(client, 'unknown.example', NOW)).toBeUndefined();
    expect(await findCompetitorByDomain(client, 'disabled.com', NOW)).toBeUndefined();
  });
});

describe('records', () => {
  it('loads the records in the active verticals, list-only ones without a promotion', async () => {
    const records = await loadCompetitorRecords(client, 'c-leo', workspace.verticals);
    // p-sports is outside the workspace's verticals: not listed.
    expect(records.map((r) => [r.id, r.status, r.promotion === undefined])).toEqual([
      ['p-active', 'active', false],
      ['p-gone', 'pending_removal', false],
      ['p-list', 'active', true],
    ]);
    const multi = await loadCompetitorRecords(client, 'c-bet', workspace.verticals);
    expect(multi.map((r) => r.id)).toEqual(['p-multi']);
    expect(await loadCompetitorRecords(client, 'c-leo', ['sports'])).toHaveLength(2);
  });

  it('counts the active records in the active verticals as tracked', async () => {
    // p-active and p-list (list-only) at c-leo, p-multi at c-bet; never p-sports.
    expect(await countTracked(client, ['c-leo', 'c-bet'], workspace.verticals)).toBe(3);
    expect(await countTracked(client, [], workspace.verticals)).toBe(0);
  });

  it('leaves the records in `outside` (not in your products) out of tracked', async () => {
    const outside = new Set(['p-list']);
    expect(await countTracked(client, ['c-leo', 'c-bet'], workspace.verticals, outside)).toBe(2);
  });
});

describe('loadComparison', () => {
  it('ignores pending_removal and list-only records (Review Focus 2)', async () => {
    const result = await loadComparison(client, workspace, NOW);
    expect(result.status).toBe('compared');
    const table = result.tables.find((t) => t.vertical === 'casino') ?? fail();
    expect(table.lines.map((l) => [l.key, l.cells])).toEqual([
      [
        'deposit_offer:bonus',
        { you: 'covered', 'c-bet': 'absent', 'c-cas': 'not_scanned', 'c-leo': 'not_covered' },
      ],
      [
        'deposit_offer:free_spins',
        { you: 'not_covered', 'c-bet': 'absent', 'c-cas': 'not_scanned', 'c-leo': 'covered' },
      ],
    ]);
    expect(table.gaps).toEqual(['deposit_offer:free_spins']);
  });
});

describe('own promotions', () => {
  it('loads them as parsed promotions', async () => {
    const own = await loadOwnPromotions(client);
    expect(own.map((p) => [p.id, p.source, p.sourceRef, p.promotion.name])).toEqual([
      ['own-current', 'website', 'https://acme.example/promos', 'Mine'],
      ['own-old', 'website', 'https://acme.example/promos', 'Mine'],
      ['own-unchecked', 'website', 'https://acme.example/promos', 'Mine'],
    ]);
  });
});

describe('changes', () => {
  it('loadActivity drops a non-significant changed diff and keeps new', async () => {
    const activity = await loadActivity(client, ['c-leo'], NOW);
    expect(activity).toHaveLength(1);
    expect(activity[0]).toMatchObject({
      domain: 'leovegas.com',
      promotionId: 'p-active',
      name: 'Name of p-active',
      diff: { kind: 'new', promotion_id: 'p-active', name: 'Spins' },
      recordedAt: hoursAgo(2),
    });
    expect(typeof activity[0]?.id).toBe('number');
    expect(activity[0]).not.toHaveProperty('provisional');
    expect(activity[0]).not.toHaveProperty('decision');
  });

  it('changedPromotions counts significant changes inside the window only', async () => {
    expect(await changedPromotions(client, 'c-leo', NOW)).toBe(1);
    expect(await changedPromotions(client, 'c-cas', NOW)).toBe(0);
  });

  it('loadActivity reads only the listed competitors with history', async () => {
    const listed = await loadCompetitors(client, workspace, NOW);
    const withHistory = listed.filter((c) => hasHistory(c.completeScans)).map((c) => c.id);
    expect(withHistory).toEqual(['c-leo']);
    // c-bet has one complete scan and a logged change: not in the activity.
    const activity = await loadActivity(client, withHistory, NOW);
    expect(activity.map((a) => [a.domain, a.promotionId])).toEqual([['leovegas.com', 'p-active']]);
    // An id not passed is not read: passing only c-bet leaves c-leo out.
    const betOnly = await loadActivity(client, ['c-bet'], NOW);
    expect(betOnly.map((a) => a.promotionId)).toEqual(['p-bet']);
    expect(await loadActivity(client, [], NOW)).toEqual([]);
  });
});

describe('promotionScope', () => {
  it('marks the records outside the active verticals and says why list-only ones have no detail', async () => {
    const scope = await promotionScope(client, ['c-leo', 'c-bet'], workspace.verticals);
    expect([...scope.outside]).toEqual(['p-sports']);
    expect(scope.listOnly).toEqual({ 'p-list': 'not_read' });
    expect((await promotionScope(client, [], workspace.verticals)).outside.size).toBe(0);
  });

  it('leaves the out-of-scope promotions out of the activity and of Changes 7d', async () => {
    const outside = new Set(['p-active']);
    expect(await loadActivity(client, ['c-leo'], NOW, outside)).toEqual([]);
    expect(await changedPromotions(client, 'c-leo', NOW, outside)).toBe(0);
  });
});

describe('changes with a quiet provisional match', () => {
  it('lists a rejected quiet provisional change but does not count it; an open one counts', async () => {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM scan_runs WHERE competitor_id = 'c-leo' ORDER BY finished_at DESC LIMIT 1`,
    );
    const runId = rows[0]?.id ?? fail();
    const quiet = (promotionId: string) => ({
      kind: 'changed',
      promotion_id: promotionId,
      field: 'name',
      from: 'Old name',
      to: 'New name',
    });
    await client.query(
      `INSERT INTO promotion_changes
         (competitor_id, scan_run_id, night, promotion_id, name, diff, provisional, decision,
          recorded_at)
       VALUES ('c-leo', $1, $2::timestamptz::date, 'p-rejected', 'Rejected one', $3,
               '{"signature":"s1","score":0.5}', 'rejected', $2),
              ('c-leo', $1, $2::timestamptz::date, 'p-open', 'Open one', $4,
               '{"signature":"s2","score":0.5}', NULL, $2)`,
      [runId, hoursAgo(3), quiet('p-rejected'), quiet('p-open')],
    );
    try {
      // p-active (significant) and p-open (an open question); the rejected one is answered.
      expect(await changedPromotions(client, 'c-leo', NOW)).toBe(2);
      const listed = (await loadActivity(client, ['c-leo'], NOW)).map((a) => [
        a.promotionId,
        a.decision,
      ]);
      expect(listed).toContainEqual(['p-rejected', 'rejected']);
      expect(listed).toContainEqual(['p-open', undefined]);
    } finally {
      await client.query(
        `DELETE FROM promotion_changes WHERE promotion_id IN ('p-rejected', 'p-open')`,
      );
    }
  });
});

describe('loadCompliance', () => {
  it('reports an older version as not_checked and does not count its flags', async () => {
    const { items, flags } = await loadCompliance(client, workspace, 'v-now');
    expect(items.map((i) => [i.promotion.id, i.state, i.report === undefined])).toEqual([
      ['own-current', 'current', false],
      ['own-old', 'not_checked', true],
      ['own-unchecked', 'not_checked', true],
    ]);
    expect(flags).toBe(1);
  });

  it('reports a result older than its promotion edit as not_checked and drops its flags', async () => {
    await client.query(
      `UPDATE own_promotions SET updated_at = r.checked_at + interval '1 second'
         FROM compliance_results r
        WHERE own_promotions.id = 'own-current' AND r.promotion_id = own_promotions.id`,
    );
    try {
      const { items, flags } = await loadCompliance(client, workspace, 'v-now');
      expect(items.find((i) => i.promotion.id === 'own-current')).toMatchObject({
        state: 'not_checked',
      });
      expect(items.find((i) => i.promotion.id === 'own-current')?.report).toBeUndefined();
      expect(flags).toBe(0);
    } finally {
      await client.query(
        `UPDATE own_promotions SET updated_at = r.checked_at - interval '1 second'
           FROM compliance_results r
          WHERE own_promotions.id = 'own-current' AND r.promotion_id = own_promotions.id`,
      );
    }
    expect((await loadCompliance(client, workspace, 'v-now')).flags).toBe(1);
  });

  it('counts own promotions that were not assessed: not checked, uncovered or not_assessed', async () => {
    // own-old (another version) and own-unchecked (no result); own-current is assessed.
    expect((await loadCompliance(client, workspace, 'v-now')).notAssessed).toBe(2);

    const withReport = async (report: unknown): Promise<number> => {
      await client.query(
        `UPDATE compliance_results SET report = $1 WHERE promotion_id = 'own-current'`,
        [JSON.stringify(report)],
      );
      return (await loadCompliance(client, workspace, 'v-now')).notAssessed;
    };
    const coverage = (jurisdiction: string, status: string) => ({
      jurisdiction,
      status,
      active_rules: 1,
      pending_rules: 1,
    });
    try {
      expect(
        await withReport({ results: [breachResult], coverage: [coverage('UKGC', 'partial')] }),
      ).toBe(3);
      expect(
        await withReport({ results: [breachResult], coverage: [coverage('MGA', 'not_covered')] }),
      ).toBe(3);
      expect(
        await withReport({
          results: [{ ...breachResult, outcome: 'not_assessed', reason: 'not_observable' }],
          coverage: [coverage('UKGC', 'covered')],
        }),
      ).toBe(3);
      // A jurisdiction the operator does not hold (the internal set) does not count.
      expect(
        await withReport({
          results: [breachResult],
          coverage: [coverage('UKGC', 'covered'), coverage('internal', 'not_covered')],
        }),
      ).toBe(2);
    } finally {
      await withReport({ results: [breachResult], coverage: [] });
    }
  });
});
