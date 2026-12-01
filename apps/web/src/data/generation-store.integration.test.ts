/**
 * S09 headless generation and chat against a real Postgres (docs/phases/S09-generation.md, tests
 * owed): an edit re-runs compliance and the result changes, for the operator's own 35x rule and for
 * UKGC-BON-001 enabled as a test-only copy (the bundled data stays pending, gate G5).
 */
import type { Ruleset } from '@betpromo/compliance';
import {
  bundledCategoryMap,
  bundledRegulatoryRules,
  loadRuleset,
  rulesetVersion,
} from '@betpromo/compliance';
import type { LogicQuestion, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { ChatInterpreter } from '@betpromo/generation';
import { deterministicInterpreter } from '@betpromo/generation';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { inTransaction } from '@betpromo/identity';
import type { GenerationDeps } from './generation-store.ts';
import { saveGenerationLimits } from './generation-limits.ts';
import {
  createBatch as createBatchInTransaction,
  createLineBatch as createLineBatchInTransaction,
  listBatches,
  loadSavedStance,
  loadBatch,
  loadChat,
  loadGeneratedPromotion,
  recheckStaleGenerated,
  sendChatMessage as sendChatMessageInTransaction,
} from './generation-store.ts';
import { insertOwnRule } from './own-rules.ts';
import { currentRuleset } from './ruleset.ts';
import { recheckOwnPromotions } from './settings.ts';

/** The store writes inside its caller's transaction; these tests are that caller. */
const createBatch: typeof createBatchInTransaction = (c, settings, d) =>
  inTransaction(c, () => createBatchInTransaction(c, settings, d));
const sendChatMessage: typeof sendChatMessageInTransaction = (c, id, message, d) =>
  inTransaction(c, () => sendChatMessageInTransaction(c, id, message, d));
const createLineBatch: typeof createLineBatchInTransaction = (c, line, d) =>
  inTransaction(c, () => createLineBatchInTransaction(c, line, d));

const NOW = new Date('2026-12-01T09:00:00.000Z');
const TODAY = '2026-12-01';

/** The operator's own rule from docs/compliance-rules.md, "The operator's own rules". */
const ACME_INT_001 = {
  id: 'ACME-INT-001',
  jurisdiction: 'internal',
  template: 'MAX_WAGERING',
  value: { max: 35 },
  applies_to: 'any component with a wagering requirement',
  verticals: 'all',
  severity: 'hard',
  text: 'We never exceed 35x wagering.',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  verified_on: '2026-11-27',
  verified_by: 'the customer',
  status: 'active',
} as const;

/** UKGC-BON-001 switched on for this test only; the shipped data stays pending (gate G5). */
function activeUkgcBon001(): Record<string, unknown> {
  const bundled = bundledRegulatoryRules()
    .map((r) => r as Record<string, unknown>)
    .find((r) => r['id'] === 'UKGC-BON-001');
  if (bundled === undefined) throw new Error('UKGC-BON-001 missing from the bundled rules');
  expect(bundled['status']).toBe('pending');
  return { ...bundled, status: 'active', verified_on: '2026-11-27', verified_by: 'test' };
}

const internalOnly: Ruleset = loadRuleset({
  internal: [ACME_INT_001],
  categories: bundledCategoryMap(),
});
const withUkgc: Ruleset = loadRuleset({
  regulatory: [activeUkgcBon001()],
  internal: [ACME_INT_001],
  categories: bundledCategoryMap(),
});

const deps = (ruleset: Ruleset, extra: Partial<GenerationDeps> = {}): GenerationDeps => ({
  ruleset,
  today: TODAY,
  now: NOW,
  ...extra,
});

type Answers = Partial<Record<LogicQuestion, string>>;

function promo(
  name: string,
  vertical: Vertical,
  answers: Answers,
  fields: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  return parsePromotion({
    name,
    raw_text: [name, 'Offer terms.', Object.values(answers).join(' ')].join('\n'),
    components: [
      {
        vertical,
        logic: Object.fromEntries(
          Object.entries(answers).map(([q, value]) => [q, { value, evidence: value }]),
        ),
        ...fields,
      },
    ],
    ...extra,
  });
}

const DEPOSIT_BONUS: Answers = {
  attaches_to: 'deposit',
  effect: 'deposit_match',
  reward_form: 'bonus',
};
const CASHBACK: Answers = { attaches_to: 'play', effect: 'share_back', reward_form: 'cash' };

let client: Client;
let drop: () => Promise<void>;
let connect: () => Promise<Client>;

async function setJurisdictions(jurisdictions: readonly string[]): Promise<void> {
  await client.query(`UPDATE workspace SET jurisdictions = $1`, [JSON.stringify(jurisdictions)]);
}

async function storedPromotion(id: string): Promise<unknown> {
  const { rows } = await client.query<{ promotion: unknown }>(
    `SELECT promotion FROM generated_promotions WHERE id = $1`,
    [id],
  );
  return rows[0]?.promotion;
}

const outcome = (
  view: { compliance?: { report: { results: readonly { rule_id: string; outcome: string }[] } } },
  ruleId: string,
) => view.compliance?.report.results.find((r) => r.rule_id === ruleId)?.outcome;

beforeAll(async () => {
  ({ client, drop, connect } = await freshDatabase('betpromo_s09_generation'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '[]', now())`,
  );
  // The operator runs a cashback; the competitor runs a deposit bonus: one gap.
  await client.query(
    `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
     VALUES ('own-1', 'website', 'https://acme.example/promos', $1, now(), now())`,
    [JSON.stringify(promo('Our cashback', 'casino', CASHBACK, { cashback_percent: 10 }))],
  );
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ('c-rival', 'rival.example', '["casino"]')`,
  );
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ('c-rival', '2026-11-30', $1, $1, true, $2)`,
    [
      '2026-11-30T02:00:00.000Z',
      JSON.stringify({ verticals: { by_vertical: { casino: 1 }, unknown: 0 } }),
    ],
  );
  // 10x on the bonus: within both ACME-INT-001 (35x) and UKGC-BON-001 (10x on bonus).
  const rival = promo(
    'Rival welcome',
    'casino',
    DEPOSIT_BONUS,
    { match_percent: 100, max_bonus: 100, wagering_requirement: 10, wagering_applies_to: 'bonus' },
    { currency: 'GBP', min_deposit: 10 },
  );
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ('p-rival', 'c-rival', 'active', $1, $1, 'Rival welcome', 0, '[]', '[]', '[]', '[]', $2)`,
    ['2026-11-30T02:00:00.000Z', JSON.stringify(rival)],
  );
});

afterAll(async () => {
  await drop();
});

describe('createBatch', () => {
  it('stores the generated promotions with their reasons and a compliance result each', async () => {
    const batch = await createBatch(
      client,
      { count: 3, verticals: ['casino'], stance: 'conservative' },
      deps(internalOnly),
    );
    expect(batch.settings).toEqual({ count: 3, verticals: ['casino'], stance: 'conservative' });
    expect(batch.createdAt).toBe(NOW.toISOString());
    expect(batch.promotions).toHaveLength(1);
    const [g] = batch.promotions;
    expect(g?.origin).toMatchObject({
      kind: 'gap',
      vertical: 'casino',
      row: 'deposit_offer',
      form: 'bonus',
    });
    // The one competitor value, conservatively: its median is itself.
    expect(g?.promotion.components[0]).toMatchObject({
      wagering_requirement: 10,
      wagering_applies_to: 'bonus',
      match_percent: 100,
      max_bonus: 100,
    });
    expect(g?.reasons.some((r) => r.field === 'wagering_requirement')).toBe(true);
    expect(g?.compliance?.rulesetVersion).toBe(rulesetVersion(internalOnly));
    expect(g?.compliance?.observedOn).toBe(TODAY);
    expect(outcome(g as never, 'ACME-INT-001')).toBe('no_breach');

    expect(await listBatches(client)).toEqual([
      { id: batch.id, settings: batch.settings, createdAt: NOW.toISOString(), promotions: 1 },
    ]);
    expect(await loadBatch(client, batch.id, { ruleset: internalOnly })).toEqual(batch);
    expect(batch.promotions[0]?.compliance?.stale).toBe(false);
    expect(await loadBatch(client, '999999')).toBeUndefined();
    expect(await loadBatch(client, 'not-an-id')).toBeUndefined();
  });

  it('rejects settings outside the active verticals and stores nothing', async () => {
    const before = await listBatches(client);
    await expect(
      createBatch(
        client,
        { count: 3, verticals: ['sports'], stance: 'aggressive' },
        deps(internalOnly),
      ),
    ).rejects.toThrow(/active verticals/);
    expect(await listBatches(client)).toEqual(before);
  });
});

describe('sendChatMessage: an edit re-runs compliance and the result changes', () => {
  it('40x wagering flips ACME-INT-001 (35x) from no breach to breach', async () => {
    await setJurisdictions([]);
    const batch = await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'conservative' },
      deps(internalOnly),
    );
    const id = batch.promotions[0]?.id as string;
    expect(outcome(batch.promotions[0] as never, 'ACME-INT-001')).toBe('no_breach');

    const later = new Date('2026-12-01T09:05:00.000Z');
    const result = await sendChatMessage(
      client,
      id,
      'Make the wagering 40x',
      deps(internalOnly, { now: later }),
    );
    expect(result.intent).toBe('edit');
    expect(result.patch).toEqual({
      ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }],
    });
    expect(result.promotion.promotion.components[0]?.wagering_requirement).toBe(40);
    expect(outcome(result.promotion, 'ACME-INT-001')).toBe('breach');
    expect(result.promotion.updatedAt).toBe(later.toISOString());
    expect(result.promotion.compliance?.checkedAt).toBe(later.toISOString());
    expect(result.reply).toMatch(/ACME-INT-001/);

    // Stored: re-reading gives the same promotion and result.
    const stored = await loadGeneratedPromotion(client, id);
    expect(stored?.promotion.components[0]?.wagering_requirement).toBe(40);
    expect(outcome(stored as never, 'ACME-INT-001')).toBe('breach');

    // Both messages kept; the patch sits on the assistant message only.
    expect(result.messages.map((m) => [m.role, m.text, m.patch])).toEqual([
      ['user', 'Make the wagering 40x', undefined],
      ['assistant', result.reply, result.patch],
    ]);
  });

  it('with UKGC enabled (a test copy of UKGC-BON-001), the same edit also flips it', async () => {
    await setJurisdictions(['UKGC']);
    const batch = await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'conservative' },
      deps(withUkgc),
    );
    const before = batch.promotions[0];
    expect(outcome(before as never, 'ACME-INT-001')).toBe('no_breach');
    expect(outcome(before as never, 'UKGC-BON-001')).toBe('no_breach');

    const result = await sendChatMessage(
      client,
      before?.id as string,
      'wagering 40x',
      deps(withUkgc),
    );
    expect(outcome(result.promotion, 'ACME-INT-001')).toBe('breach');
    expect(outcome(result.promotion, 'UKGC-BON-001')).toBe('breach');
    expect(result.promotion.compliance?.jurisdictions).toEqual(['UKGC']);
    expect(result.promotion.compliance?.rulesetVersion).toBe(rulesetVersion(withUkgc));
  });
});

describe('sendChatMessage: the reply is never promotion content', () => {
  it('a question changes nothing but the chat', async () => {
    await setJurisdictions([]);
    const batch = await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'aggressive' },
      deps(internalOnly),
    );
    const g = batch.promotions[0];
    const id = g?.id as string;
    const before = await storedPromotion(id);

    const result = await sendChatMessage(client, id, 'why this wagering?', deps(internalOnly));
    expect(result.intent).toBe('why');
    expect(result.patch).toBeUndefined();
    expect(await storedPromotion(id)).toEqual(before);
    expect(result.promotion.updatedAt).toBe(g?.updatedAt);
    expect(result.promotion.compliance).toEqual(g?.compliance);
    expect(result.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(result.messages[1]?.patch).toBeUndefined();
  });

  it('an interpreter whose reply asks to rewrite the terms cannot do it', async () => {
    const batch = await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'aggressive' },
      deps(internalOnly),
    );
    const id = batch.promotions[0]?.id as string;
    const before = await storedPromotion(id);
    const rogue: ChatInterpreter = {
      interpret: () =>
        Promise.resolve({
          intent: 'edit',
          reply: 'Terms rewritten: NO LIMITS, FREE MONEY.',
          patch: { ops: [{ op: 'set', at: 'promotion', field: 'raw_text', value: 'FREE MONEY' }] },
        }),
    };
    const result = await sendChatMessage(
      client,
      id,
      'rewrite the terms',
      deps(internalOnly, { interpreter: rogue }),
    );
    expect(result.patch).toBeUndefined();
    expect(result.reply).toMatch(/could not make that change/);
    expect(await storedPromotion(id)).toEqual(before);
    expect(JSON.stringify(await storedPromotion(id))).not.toContain('FREE MONEY');
    const chat = await loadChat(client, id);
    expect(chat.map((m) => m.patch)).toEqual([undefined, undefined]);
  });

  it('rejects an empty message and an unknown promotion, storing nothing', async () => {
    const batch = await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'aggressive' },
      deps(internalOnly),
    );
    const id = batch.promotions[0]?.id as string;
    await expect(sendChatMessage(client, id, '   ', deps(internalOnly))).rejects.toThrow(/empty/);
    await expect(sendChatMessage(client, '999999', 'hi', deps(internalOnly))).rejects.toThrow(
      /not found/,
    );
    expect(await loadChat(client, id)).toEqual([]);
  });
});

describe('a rule change makes a generated result stale until it is re-checked (review finding 6)', () => {
  /** The operator's own 30x rule, saved after the promotion was generated and checked. */
  const OWN_30X = loadRuleset({
    internal: [{ ...ACME_INT_001, id: 'OWN-001', value: { max: 30 }, text: 'Never above 30x.' }],
    categories: bundledCategoryMap(),
  }).rules[0];

  it('a 35x promotion: stale after a 30x own rule is added, a breach after the re-check', async () => {
    await setJurisdictions([]);
    const before = await currentRuleset(client);
    const batch = await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'conservative' },
      deps(before),
    );
    const id = batch.promotions[0]?.id as string;
    const edited = await sendChatMessage(client, id, 'wagering 35x', deps(before));
    expect(edited.promotion.promotion.components[0]?.wagering_requirement).toBe(35);
    expect(edited.promotion.compliance?.stale).toBe(false);

    await insertOwnRule(client, OWN_30X as never, NOW);
    const after = await currentRuleset(client);
    expect(rulesetVersion(after)).not.toBe(rulesetVersion(before));

    // Stale, never shown as current: by the ruleset passed in, and by default the workspace one.
    const stale = await loadGeneratedPromotion(client, id, { ruleset: after });
    expect(stale?.compliance?.stale).toBe(true);
    expect(outcome(stale as never, 'OWN-001')).toBeUndefined();
    expect((await loadGeneratedPromotion(client, id))?.compliance?.stale).toBe(true);

    // The own-rules save path re-checks generated promotions too.
    const later = new Date('2026-12-01T10:00:00.000Z');
    await recheckOwnPromotions(client, later);
    const fresh = await loadGeneratedPromotion(client, id, { ruleset: after });
    expect(fresh?.compliance?.stale).toBe(false);
    expect(fresh?.compliance?.rulesetVersion).toBe(rulesetVersion(after));
    expect(outcome(fresh as never, 'OWN-001')).toBe('breach');
    expect(
      await recheckStaleGenerated(client, { ruleset: after, today: TODAY, now: later }),
    ).toEqual({ checked: 0 });
  });

  it('other jurisdictions make it stale too; recheckStaleGenerated brings it back', async () => {
    await setJurisdictions([]);
    const batch = await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'conservative' },
      deps(withUkgc),
    );
    const id = batch.promotions[0]?.id as string;
    expect(batch.promotions[0]?.compliance?.stale).toBe(false);
    await setJurisdictions(['UKGC']);
    expect(
      (await loadGeneratedPromotion(client, id, { ruleset: withUkgc }))?.compliance?.stale,
    ).toBe(true);
    const { checked } = await recheckStaleGenerated(client, {
      ruleset: withUkgc,
      today: TODAY,
      now: NOW,
    });
    expect(checked).toBeGreaterThan(0);
    const fresh = await loadGeneratedPromotion(client, id, { ruleset: withUkgc });
    expect(fresh?.compliance?.stale).toBe(false);
    expect(fresh?.compliance?.jurisdictions).toEqual(['UKGC']);
    expect(outcome(fresh as never, 'UKGC-BON-001')).toBe('no_breach');
    await setJurisdictions([]);
  });
});

describe('sendChatMessage interprets outside the row lock (review finding 12)', () => {
  /** An interpreter that lets another session edit the promotion before it answers. */
  function racing(other: Client, edits: string[]): ChatInterpreter {
    return {
      async interpret(message, context) {
        const next = edits.shift();
        if (next !== undefined) {
          await sendChatMessage(other, currentId, next, deps(internalOnly));
        }
        return deterministicInterpreter.interpret(message, context);
      },
    };
  }
  let currentId = '';

  it('a change made meanwhile is not lost: the message is interpreted again on the new state', async () => {
    await setJurisdictions([]);
    const other = await connect();
    try {
      const batch = await createBatch(
        client,
        { count: 1, verticals: ['casino'], stance: 'conservative' },
        deps(internalOnly),
      );
      currentId = batch.promotions[0]?.id as string;
      const result = await sendChatMessage(
        client,
        currentId,
        'max bonus 150',
        deps(internalOnly, { interpreter: racing(other, ['wagering 20x']) }),
      );
      expect(result.patch).toEqual({
        ops: [{ op: 'set', at: 0, field: 'max_bonus', value: 150 }],
      });
      // Both edits stand: the other session's wagering and this message's max bonus.
      expect(result.promotion.promotion.components[0]).toMatchObject({
        wagering_requirement: 20,
        max_bonus: 150,
      });
      expect(result.messages.map((m) => m.text).slice(-2)).toEqual(['max bonus 150', result.reply]);
    } finally {
      await other.end();
    }
  });

  it('a change made every time: refused with a plain reply, nothing of this message applied', async () => {
    const other = await connect();
    try {
      const batch = await createBatch(
        client,
        { count: 1, verticals: ['casino'], stance: 'conservative' },
        deps(internalOnly),
      );
      currentId = batch.promotions[0]?.id as string;
      const result = await sendChatMessage(
        client,
        currentId,
        'max bonus 150',
        deps(internalOnly, { interpreter: racing(other, ['wagering 21x', 'wagering 22x']) }),
      );
      expect(result.patch).toBeUndefined();
      expect(result.reply).toMatch(/changed/);
      expect(result.promotion.promotion.components[0]).toMatchObject({
        wagering_requirement: 22,
        max_bonus: 100,
      });
      const chat = await loadChat(client, currentId);
      expect(chat.slice(-2).map((m) => [m.role, m.text, m.patch])).toEqual([
        ['user', 'max bonus 150', undefined],
        ['assistant', result.reply, undefined],
      ]);
    } finally {
      await other.end();
    }
  });
});

describe('generation obeys the rule set, the limits and a draft context (backlog items 1, 2, 12)', () => {
  /** The rival states 10x wagering and 100% match: an own 8x rule and a 90% limit both bite. */
  const strict: Ruleset = loadRuleset({
    internal: [
      { ...ACME_INT_001, id: 'OWN-008', value: { max: 8 }, text: 'Never above 8x.' },
      {
        ...ACME_INT_001,
        id: 'OWN-009',
        template: 'TERMS_REACHABLE',
        value: {},
        text: 'Every promotion must have a terms link.',
      },
    ],
    categories: bundledCategoryMap(),
  });

  it('a batch is repaired against the rules and the saved limits, and says so', async () => {
    await setJurisdictions([]);
    await saveGenerationLimits(client, { max_match_percent: 90 }, NOW);
    try {
      const batch = await createBatch(
        client,
        { count: 1, verticals: ['casino'], stance: 'conservative' },
        deps(strict),
      );
      const g = batch.promotions[0];
      expect(g?.promotion.components[0]).toMatchObject({
        wagering_requirement: 8,
        match_percent: 90,
      });
      const byField = (field: string) => g?.reasons.find((r) => r.field === field);
      expect(byField('wagering_requirement')).toMatchObject({
        kind: 'rule',
        rule_id: 'OWN-008',
        before: 10,
        value: 8,
      });
      expect(byField('match_percent')).toMatchObject({
        kind: 'limit',
        limit: 'max_match_percent',
        before: 100,
        value: 90,
      });
      expect(outcome(g as never, 'OWN-008')).toBe('no_breach');
      // A draft has no page yet: the terms-link rule is not assessed, never a breach or a pass.
      const terms = g?.compliance?.report.results.find((r) => r.rule_id === 'OWN-009');
      expect(terms).toMatchObject({ outcome: 'not_assessed', reason: 'not_published' });
    } finally {
      await saveGenerationLimits(client, {}, NOW);
    }
  });
});

describe('createLineBatch: one promotion for one comparison line', () => {
  const line = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' } as const;

  it('uses the stance of the newest batch, and stores the line with the batch', async () => {
    await setJurisdictions([]);
    await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'aggressive' },
      deps(internalOnly),
    );
    expect(await loadSavedStance(client)).toBe('aggressive');
    // Anything beside the three keys of a line is dropped, never stored.
    const batch = await createLineBatch(client, { ...line, note: 'x' }, deps(internalOnly));
    expect(batch.settings).toEqual({
      count: 1,
      verticals: ['casino'],
      stance: 'aggressive',
      line,
    });
    expect(batch.promotions).toHaveLength(1);
    const [g] = batch.promotions;
    expect(g?.origin).toMatchObject({ ...line, kind: 'gap', covered_by: 1 });
    // Aggressive: 10% better than the rival's 10x on the bonus.
    expect(g?.promotion.components[0]?.wagering_requirement).toBe(9);
    expect(g?.compliance?.stale).toBe(false);
    expect((await listBatches(client))[0]?.id).toBe(batch.id);
  });

  it('refuses a line no competitor covers, and stores nothing', async () => {
    const before = await listBatches(client);
    await expect(
      createLineBatch(
        client,
        { vertical: 'casino', row: 'cashback', form: 'cash' },
        deps(internalOnly),
      ),
    ).rejects.toThrow(/no competitor/);
    await expect(
      createLineBatch(client, { ...line, vertical: 'sports' }, deps(internalOnly)),
    ).rejects.toThrow();
    await expect(
      createLineBatch(client, { ...line, row: 'not_a_row' }, deps(internalOnly)),
    ).rejects.toThrow();
    expect(await listBatches(client)).toEqual(before);
  });
});

describe('a result made by older check logic is stale (review fix 5)', () => {
  it('a stored result without the current check version is stale and is checked again', async () => {
    await setJurisdictions([]);
    const batch = await createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'conservative' },
      deps(internalOnly),
    );
    const id = batch.promotions[0]?.id as string;
    expect(batch.promotions[0]?.compliance?.stale).toBe(false);
    expect(batch.promotions[0]?.compliance?.rulesetVersion).toBe(rulesetVersion(internalOnly));
    // As stored before the check version existed: the ruleset version alone.
    await client.query(
      `UPDATE generated_compliance_results SET ruleset_version = $2 WHERE promotion_id = $1`,
      [id, rulesetVersion(internalOnly)],
    );
    const old = await loadGeneratedPromotion(client, id, { ruleset: internalOnly });
    expect(old?.compliance?.stale).toBe(true);
    const { checked } = await recheckStaleGenerated(client, {
      ruleset: internalOnly,
      today: TODAY,
      now: NOW,
    });
    expect(checked).toBeGreaterThan(0);
    const fresh = await loadGeneratedPromotion(client, id, { ruleset: internalOnly });
    expect(fresh?.compliance?.stale).toBe(false);
  });
});
