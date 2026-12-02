/**
 * The line's draft made in the chat (S10h spec §2 goals 7–8, §7.2–§7.3) against a real Postgres:
 * the base rules, one draft per line (also when two turns race), and the draft stored like every
 * draft, so "Your draft", compliance and Export keep working.
 */
import type { Ruleset } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import type { Patch } from '@betpromo/generation';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { AlreadyDraftedError, createChatDraft, createGapDraft } from './line-drafts.ts';
import type { LineKey } from './line-view.ts';
import { withLatestRuleset } from './ruleset.ts';

const NOW = new Date('2026-12-02T09:00:00.000Z');
const TODAY = '2026-12-02';
const GAP: LineKey = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' };
const RACE: LineKey = { vertical: 'casino', row: 'signup_reward', form: 'cash' };
const COVERED: LineKey = { vertical: 'casino', row: 'signup_reward', form: 'free_spins' };

const wager = (value: number): Patch => ({
  ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value }],
});

const signup = (name: string, form: string, words: string, extra: Record<string, unknown>) =>
  parsePromotion({
    name,
    raw_text: `${name}\nRegister and receive ${words} with 30x wagering.`,
    currency: 'GBP',
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'registration', evidence: 'Register' },
          effect: { value: 'reward', evidence: `receive ${words}` },
          reward_form: { value: form, evidence: words },
        },
        wagering_requirement: 30,
        ...extra,
      },
    ],
  });

let client: Client;
let connect: () => Promise<Client>;
let drop: () => Promise<void>;

async function competitorPromotion(id: string, promotion: unknown): Promise<void> {
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ($1, 'c-rival', 'active', now(), now(), $1, 0, '[]', '[]', '[]', '[]', $2)`,
    [id, JSON.stringify(promotion)],
  );
}

/** Runs `createChatDraft` the way the chat route does: under the re-check lock, in a transaction. */
function create(db: Client, key: LineKey, base: string, patch: Patch) {
  return withLatestRuleset(db, (ruleset: Ruleset) =>
    createChatDraft(db, key, { base, patch }, { ruleset, today: TODAY, now: NOW }),
  );
}

async function draftsOf(key: LineKey): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM generated_promotions
      WHERE origin ->> 'vertical' = $1 AND origin ->> 'row' = $2 AND origin ->> 'form' = $3`,
    [key.vertical, key.row, key.form],
  );
  return rows[0]?.n ?? 0;
}

beforeAll(async () => {
  ({ client, connect, drop } = await freshDatabase('betpromo_s10h_chat_drafts'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '[]', now())`,
  );
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ('c-rival', 'rival.example', '["casino"]')`,
  );
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ('c-rival', '2026-12-01', $1, $1, true, $2)`,
    [
      '2026-12-01T02:00:00.000Z',
      JSON.stringify({ verticals: { by_vertical: { casino: 3 }, unknown: 0 } }),
    ],
  );
  await competitorPromotion(
    'p-welcome',
    parsePromotion({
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
          wagering_requirement: 30,
        },
      ],
    }),
  );
  await competitorPromotion(
    'p-spins',
    signup('Rival spins', 'free_spins', 'free spins', { spins_count: 50 }),
  );
  await competitorPromotion(
    'p-cash',
    signup('Rival sign-up money', 'cash', 'cash', { reward_amount: 10 }),
  );
  await client.query(
    `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
     VALUES ('own-spins', 'document', 'doc', $1, now(), now())`,
    [JSON.stringify(signup('Our spins', 'free_spins', 'free spins', { spins_count: 40 }))],
  );
});

afterAll(async () => {
  await drop();
});

describe('createChatDraft', () => {
  it('refuses a competitor base while a promotion of yours is on the line', async () => {
    const r = await create(client, COVERED, 'competitor:p-spins', wager(20));
    expect(r.ok).toBe(false);
    expect(await draftsOf(COVERED)).toBe(0);
  });

  it('refuses the generator on a line that is not a gap', async () => {
    const r = await create(client, COVERED, 'generator', wager(20));
    expect(r.ok).toBe(false);
  });

  it('refuses a base that is not on the line', async () => {
    const r = await create(client, GAP, 'own:own-spins', wager(20));
    expect(r.ok).toBe(false);
    expect(await draftsOf(GAP)).toBe(0);
  });

  it('makes the draft from your promotion, stored like every draft', async () => {
    const r = await create(client, COVERED, 'own:own-spins', wager(20));
    if (!r.ok) throw new Error(r.message);
    expect(r.view.origin).toMatchObject({
      kind: 'chat',
      ...COVERED,
      base: { party: 'own', promotion_id: 'own-spins' },
    });
    expect(r.view.promotion.components[0]?.wagering_requirement).toBe(20);
    expect(r.view.promotion.components[0]?.spins_count).toBe(40);
    expect(r.view.compliance).toBeDefined();
    expect(await draftsOf(COVERED)).toBe(1);
  });

  it('refuses a second draft on the same line', async () => {
    const r = await create(client, COVERED, 'own:own-spins', wager(25));
    expect(r.ok).toBe(false);
    expect(await draftsOf(COVERED)).toBe(1);
  });

  it('makes the draft of a gap line from the generator', async () => {
    const r = await create(client, GAP, 'generator', wager(20));
    if (!r.ok) throw new Error(r.message);
    expect(r.view.origin).toMatchObject({ kind: 'chat', base: { party: 'generator' } });
  });

  it('stores one draft when two turns create on the same line at once', async () => {
    const a = await connect();
    const b = await connect();
    try {
      const results = await Promise.all([
        create(a, RACE, 'competitor:p-cash', wager(20)),
        create(b, RACE, 'competitor:p-cash', wager(25)),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await draftsOf(RACE)).toBe(1);
    } finally {
      await a.end();
      await b.end();
    }
  });
});

describe('Generate never makes a second draft (final review)', () => {
  it('refuses Generate on a gap line that already has a draft from the chat', async () => {
    // GAP already has the chat's generator draft (above): Generate must not add another.
    const before = await draftsOf(GAP);
    expect(before).toBe(1);
    await expect(
      withLatestRuleset(client, (ruleset: Ruleset) =>
        createGapDraft(client, GAP, { ruleset, today: TODAY, now: NOW }),
      ),
    ).rejects.toBeInstanceOf(AlreadyDraftedError);
    expect(await draftsOf(GAP)).toBe(1);
  });
});
