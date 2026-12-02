/**
 * Backlog items 8 and 9 against a real Postgres: the newest generated promotion of each comparison
 * line ("Your draft" on /compare), linked to its line by the stored origin (vertical, row, form),
 * from a /generate batch or a one-line batch alike; read in one query; shown with its compliance
 * only while that result is current (CLAUDE.md rule 7).
 */
import type { Rule } from '@betpromo/compliance';
import { bundledCategoryMap, loadRuleset } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import { inTransaction } from '@betpromo/identity';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import {
  createBatch,
  createLineBatch,
  loadGeneratedPromotion,
  recheckStaleForScreens,
} from './generation-store.ts';
import {
  NotAGapError,
  createGapDraft,
  loadLineDrafts,
  loadScreenLineDrafts,
  toLineDraft,
} from './line-drafts.ts';
import { withLatestRuleset } from './ruleset.ts';
import type { Workspace } from './workspace.ts';
import { loadWorkspace } from './workspace.ts';

const NOW = new Date('2026-12-01T09:00:00.000Z');
const LATER = new Date('2026-12-01T10:00:00.000Z');
const TODAY = '2026-12-01';
const LINE = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' } as const;
const KEY = 'deposit_offer:bonus';

const rule = (max: number): Rule =>
  ({
    id: 'OWN-001',
    jurisdiction: 'internal',
    template: 'MAX_WAGERING',
    value: { max },
    applies_to: 'any component with a wagering requirement',
    verticals: 'all',
    severity: 'hard',
    text: `We never exceed ${String(max)}x wagering.`,
    document: 'Acme promotional policy v3',
    url: 'https://acme.example/policy',
    verified_on: TODAY,
    verified_by: 'owner@acme.example',
    status: 'active',
  }) as Rule;

const rulesetWith = (max: number) =>
  loadRuleset({ internal: [rule(max)], categories: bundledCategoryMap() });

let client: Client;
let drop: () => Promise<void>;
let workspace: Workspace;

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10c_line_drafts'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino", "live_casino"]', '[]', now())`,
  );
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ('c-rival', 'rival.example', '["casino", "live_casino"]')`,
  );
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ('c-rival', '2026-11-30', $1, $1, true, $2)`,
    [
      '2026-11-30T02:00:00.000Z',
      JSON.stringify({ verticals: { by_vertical: { casino: 1, live_casino: 1 }, unknown: 0 } }),
    ],
  );
  const welcome = parsePromotion({
    name: 'Rival welcome',
    raw_text: 'Rival welcome\nDeposit and get a bonus with 30x wagering.',
    currency: 'GBP',
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'deposit', evidence: 'Deposit' },
          effect: { value: 'deposit_match', evidence: 'get a bonus' },
          reward_form: { value: 'bonus', evidence: 'bonus' },
        },
        match_percent: 100,
        max_bonus: 100,
        wagering_requirement: 30,
      },
    ],
  });
  const tables = parsePromotion({
    name: 'Rival tables',
    raw_text: 'Rival tables\nDeposit and get a live casino bonus with 30x wagering.',
    currency: 'GBP',
    components: [
      {
        vertical: 'live_casino',
        logic: {
          attaches_to: { value: 'deposit', evidence: 'Deposit' },
          effect: { value: 'deposit_match', evidence: 'get a live casino bonus' },
          reward_form: { value: 'bonus', evidence: 'bonus' },
        },
        match_percent: 50,
        wagering_requirement: 30,
      },
    ],
  });
  for (const [id, name, promotion] of [
    ['p-welcome', 'Rival welcome', welcome],
    ['p-tables', 'Rival tables', tables],
  ] as const) {
    await client.query(
      `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
         position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
       VALUES ($1, 'c-rival', 'active', $2, $2, $3, 0, '[]', '[]', '[]', '[]', $4)`,
      [id, '2026-11-30T02:00:00.000Z', name, JSON.stringify(promotion)],
    );
  }
  const loaded = await loadWorkspace(client);
  if (loaded === undefined) throw new Error('no workspace');
  workspace = loaded;
});

afterAll(async () => {
  await drop();
});

describe('loadLineDrafts', () => {
  it('has no draft for any line before anything is generated', async () => {
    expect(await loadLineDrafts(client, workspace, { ruleset: rulesetWith(35) })).toEqual({});
  });

  it('links a /generate draft to its line by its stored origin', async () => {
    const at35 = rulesetWith(35);
    const batch = await inTransaction(client, () =>
      createBatch(
        client,
        { count: 2, verticals: ['casino', 'live_casino'], stance: 'conservative' },
        { ruleset: at35, today: TODAY, now: NOW },
      ),
    );
    const casino = batch.promotions.find((p) => p.origin.vertical === 'casino');
    const live = batch.promotions.find((p) => p.origin.vertical === 'live_casino');
    if (casino === undefined || live === undefined) throw new Error('expected one per product');

    const drafts = await loadLineDrafts(client, workspace, { ruleset: at35 });
    expect(Object.keys(drafts).sort()).toEqual(['casino', 'live_casino']);
    const draft = drafts.casino?.[KEY];
    expect(draft).toMatchObject({
      id: casino.id,
      // No own promotion: the line most competitors cover, a common offer.
      origin: { ...LINE, kind: 'common' },
      promotion: casino.promotion,
      reasons: casino.reasons,
      createdAt: NOW.toISOString(),
    });
    // The result was made under these rules: it is the current one.
    expect(draft?.report).toEqual(casino.compliance?.report);
    expect(drafts.live_casino?.[KEY]?.id).toBe(live.id);
  });

  it('shows the newest draft of a line: Generate again makes a new one, which wins', async () => {
    const at35 = rulesetWith(35);
    const first = await inTransaction(client, () =>
      createLineBatch(client, LINE, { ruleset: at35, today: TODAY, now: LATER }),
    );
    const second = await inTransaction(client, () =>
      createLineBatch(client, LINE, { ruleset: at35, today: TODAY, now: LATER }),
    );
    const firstId = first.promotions[0]?.id;
    const secondId = second.promotions[0]?.id;
    expect(firstId).toBeDefined();
    expect(secondId).not.toBe(firstId);

    const drafts = await loadLineDrafts(client, workspace, { ruleset: at35 });
    // Same time: the later insert is the newer one.
    expect(drafts.casino?.[KEY]?.id).toBe(secondId);
    // Another line keeps its own draft.
    expect(drafts.live_casino?.[KEY]).toBeDefined();
  });

  it('reads every line in one query, whatever the number of lines', async () => {
    let queries = 0;
    const counting = new Proxy(client, {
      get(target, prop, receiver) {
        if (prop === 'query') {
          return (...args: Parameters<Client['query']>) => {
            queries += 1;
            return (target.query as (...a: unknown[]) => unknown)(...args);
          };
        }
        return Reflect.get(target, prop, receiver) as unknown;
      },
    });
    const drafts = await loadLineDrafts(counting, workspace, { ruleset: rulesetWith(35) });
    expect(Object.keys(drafts)).toHaveLength(2);
    expect(queries).toBe(1);
  });

  it('reads only the products asked for', async () => {
    const casinoOnly = { ...workspace, verticals: ['casino'] } as Workspace;
    const drafts = await loadLineDrafts(client, casinoOnly, { ruleset: rulesetWith(35) });
    expect(Object.keys(drafts)).toEqual(['casino']);
  });

  it('shows no result once the rules change, and the current one after the screen re-check', async () => {
    // The operator tightens the rule: the stored result is stale, so it is not shown as current.
    const stale = await loadLineDrafts(client, workspace, { ruleset: rulesetWith(25) });
    expect(stale.casino?.[KEY]).toBeDefined();
    expect(stale.casino?.[KEY]?.report).toBeUndefined();

    // What /compare runs before it reads, like the generate screens.
    const ruleset = await recheckStaleForScreens(client, LATER);
    const fresh = await loadLineDrafts(client, workspace, { ruleset });
    expect(fresh.casino?.[KEY]?.report).toBeDefined();
    expect(fresh.live_casino?.[KEY]?.report).toBeDefined();
  });

  it('shows no result after a later edit of the draft until it is checked again', async () => {
    const ruleset = await recheckStaleForScreens(client, LATER);
    const id = (await loadLineDrafts(client, workspace, { ruleset })).casino?.[KEY]?.id ?? '';
    await client.query(
      `UPDATE generated_promotions SET updated_at = $2, version = version + 1 WHERE id = $1`,
      [id, new Date('2026-12-01T11:00:00.000Z')],
    );
    const drafts = await loadLineDrafts(client, workspace, { ruleset });
    expect(drafts.casino?.[KEY]?.report).toBeUndefined();
  });
});

describe('toLineDraft', () => {
  it('is what the drawer shows of a stored draft: no result when there is no current one', async () => {
    const at35 = rulesetWith(35);
    const batch = await inTransaction(client, () =>
      createLineBatch(client, LINE, { ruleset: at35, today: TODAY, now: LATER }),
    );
    const view = batch.promotions[0];
    if (view === undefined) throw new Error('nothing generated');
    expect(toLineDraft(view)).toEqual({
      id: view.id,
      origin: view.origin,
      promotion: view.promotion,
      reasons: view.reasons,
      report: view.compliance?.report,
      createdAt: view.createdAt,
    });
    const stale = await loadGeneratedPromotion(client, view.id, { ruleset: rulesetWith(25) });
    if (stale === undefined) throw new Error('vanished');
    expect(toLineDraft(stale).report).toBeUndefined();
  });
});

describe('loadScreenLineDrafts: what /compare reads', () => {
  it('re-checks stale results before it reads, so they are current', async () => {
    const drafts = await loadScreenLineDrafts(client, workspace, LATER);
    expect(drafts.casino?.[KEY]?.report).toBeDefined();
  });

  it('still reads when the re-check fails: stale results show as not checked yet', async () => {
    const errors: unknown[] = [];
    const drafts = await loadScreenLineDrafts(client, workspace, LATER, {
      // Fails inside the re-check's own transaction, as a throwing check would.
      recheck: (c) =>
        withLatestRuleset(c, () => Promise.reject(new Error('one stale draft failed'))),
      // A ruleset other than the stored one: every stored result is stale against it.
      fallback: () => Promise.resolve(rulesetWith(25)),
      log: (error) => errors.push(error),
    });
    expect(errors).toHaveLength(1);
    expect(drafts.casino?.[KEY]).toBeDefined();
    expect(drafts.casino?.[KEY]?.report).toBeUndefined();
    // The failed re-check left no transaction open: the client still reads.
    const { rows } = await client.query<{ ok: number }>('SELECT 1 AS ok');
    expect(rows[0]?.ok).toBe(1);
  });
});

describe('createGapDraft: Generate on /compare drafts only for a gap', () => {
  const count = async (table: string): Promise<number> =>
    (await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]?.n ?? 0;

  beforeAll(async () => {
    // One draft per line (S10h): Generate refuses a line that already has one, so the drafts the
    // tests above stored are removed first.
    await client.query('DELETE FROM generation_batches');
    // The operator now runs a live casino deposit bonus: that line is no gap; casino's still is.
    const own = parsePromotion({
      name: 'Our live tables',
      raw_text: 'Our live tables\nDeposit and get a live casino bonus.',
      components: [
        {
          vertical: 'live_casino',
          logic: {
            attaches_to: { value: 'deposit', evidence: 'Deposit' },
            effect: { value: 'deposit_match', evidence: 'get a live casino bonus' },
            reward_form: { value: 'bonus', evidence: 'live casino bonus' },
          },
        },
      ],
    });
    await client.query(
      `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
       VALUES ('own-live', 'website', 'https://acme.example/promos', $1, now(), now())`,
      [JSON.stringify(own)],
    );
  });

  it('stores a draft for a gap line', async () => {
    const view = await inTransaction(client, () =>
      createGapDraft(client, LINE, { ruleset: rulesetWith(35), today: TODAY, now: LATER }),
    );
    expect(view.origin).toMatchObject({ ...LINE, kind: 'gap' });
  });

  it('refuses a line that is not a gap and stores nothing', async () => {
    const batches = await count('generation_batches');
    const promotions = await count('generated_promotions');
    await expect(
      inTransaction(client, () =>
        createGapDraft(
          client,
          { ...LINE, vertical: 'live_casino' },
          { ruleset: rulesetWith(35), today: TODAY, now: LATER },
        ),
      ),
    ).rejects.toBeInstanceOf(NotAGapError);
    expect(await count('generation_batches')).toBe(batches);
    expect(await count('generated_promotions')).toBe(promotions);
  });
});
