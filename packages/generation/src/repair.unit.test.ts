/**
 * Generation obeys the rule set and the operator's generation limits (backlog design 2026-12-01,
 * items 1 and 2), and generates for one line. Approach "generate, check, repair": the draft is
 * generated as before, checked with the same engine the compliance check uses (mechanical rules
 * only), and repaired per template; whatever cannot be repaired is said in a reason and left for
 * the check to flag.
 *
 * The base data (test-support.ts): the casino deposit-bonus line has wagering 35x, 30x and 40x on
 * the bonus (conservative 35x, aggressive 27x), match 100%, 100% and 50%, maximum bonus 200 and 100
 * GBP (and 500 EUR, left out); the free-spins line has 50 and 20 spins and a 100 GBP maximum win.
 */
import type { ComplianceReport } from '@betpromo/compliance';
import {
  bundledCategoryMap,
  bundledRegulatoryRules,
  checkPromotion,
  loadRuleset,
} from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import { rowOf } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { generate, generateLine, parseTargetLine } from './generate.ts';
import { applyPatch } from './patch.ts';
import { renderTerms } from './render.ts';
import {
  COMPETITORS,
  DEPOSIT_BONUS,
  DEPOSIT_SPINS,
  input,
  promo,
  reparse,
} from './test-support.ts';
import type {
  ComplianceContext,
  GeneratedPromotion,
  GenerationInput,
  GenerationLimits,
  Reason,
} from './types.ts';

const TODAY = '2026-12-01';

function ownRule(
  id: string,
  template: string,
  value: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    jurisdiction: 'internal',
    template,
    value,
    applies_to: 'any promotion',
    verticals: 'all',
    severity: 'hard',
    text: `Rule ${id}.`,
    document: 'Acme promotional policy v3',
    url: 'https://acme.example/policy',
    verified_on: '2026-11-27',
    verified_by: 'the customer',
    status: 'active',
    ...extra,
  };
}

function rulesOf(
  internal: Record<string, unknown>[],
  regulatory: Record<string, unknown>[] = [],
  jurisdictions: readonly string[] = [],
): ComplianceContext {
  return {
    ruleset: loadRuleset({ internal, regulatory, categories: bundledCategoryMap() }),
    jurisdictions,
    observedOn: TODAY,
  };
}

/** A bundled regulatory rule switched on for a test: the shipped data stays pending (gate G5). */
const activated = (id: string): Record<string, unknown> => ({
  ...(bundledRegulatoryRules().find((r) => (r as { id: string }).id === id) as Record<
    string,
    unknown
  >),
  status: 'active',
});

const BONUS_LINE = (g: readonly GeneratedPromotion[]) =>
  g.find((p) => p.origin.form === 'bonus') as GeneratedPromotion;
const SPINS_LINE = (g: readonly GeneratedPromotion[]) =>
  g.find((p) => p.origin.form === 'free_spins') as GeneratedPromotion;

const valueOf = (g: GeneratedPromotion, field: string): unknown =>
  (g.promotion.components[0] as unknown as Record<string, unknown>)[field];

const reasonAt = (g: GeneratedPromotion, at: 'promotion' | number, field: string) =>
  g.reasons.find((r) => r.at === at && r.field === field);

const check = (p: ParsedPromotion, rules: ComplianceContext): Promise<ComplianceReport> =>
  checkPromotion({ promotion: p, ...rules, draft: true });

const outcomeOf = async (p: ParsedPromotion, rules: ComplianceContext, id: string) =>
  (await check(p, rules)).results.find((r) => r.rule_id === id)?.outcome;

/** Every promotion is schema-valid and its text follows its fields and its removals. */
function expectValid(g: GeneratedPromotion): void {
  expect(reparse(g.promotion)).toEqual(g.promotion);
}

describe('rule repair: MAX_WAGERING', () => {
  it('lowers the wagering to the rule maximum and names the rule in the reason', async () => {
    const rules = rulesOf([ownRule('OWN-003', 'MAX_WAGERING', { max: 30 })]);
    const g = BONUS_LINE(generate(input({ rules })));
    expect(valueOf(g, 'wagering_requirement')).toBe(30);
    const reason = reasonAt(g, 0, 'wagering_requirement');
    expect(reason).toMatchObject({
      kind: 'rule',
      rule_id: 'OWN-003',
      template: 'MAX_WAGERING',
      applied: true,
      before: 35,
      value: 30,
      previous: { kind: 'value', value: 35 },
    });
    expect(reason?.text).toBe(
      'Wagering requirement 30x: limited to 30x by your rule OWN-003 (from competitors it would be 35x).',
    );
    expect(g.promotion.raw_text).toContain('Wagering requirement: 30x.');
    expect(await outcomeOf(g.promotion, rules, 'OWN-003')).toBe('no_breach');
    expectValid(g);
  });

  it('leaves a value already within the rule untouched, with its competitor reason', () => {
    const rules = rulesOf([ownRule('OWN-003', 'MAX_WAGERING', { max: 50 })]);
    const g = BONUS_LINE(generate(input({ rules })));
    expect(valueOf(g, 'wagering_requirement')).toBe(35);
    expect(reasonAt(g, 0, 'wagering_requirement')?.kind).toBe('value');
  });

  it("obeys a regulatory rule of a licence the operator holds, and names the regulator's rule", async () => {
    const ukgc = activated('UKGC-BON-001');
    const held = rulesOf([], [ukgc], ['UKGC']);
    const g = BONUS_LINE(generate(input({ rules: held })));
    expect(valueOf(g, 'wagering_requirement')).toBe(10);
    expect(reasonAt(g, 0, 'wagering_requirement')?.text).toContain(
      'limited to 10x by the UKGC rule UKGC-BON-001',
    );
    expect(await outcomeOf(g.promotion, held, 'UKGC-BON-001')).toBe('no_breach');

    const notHeld = BONUS_LINE(generate(input({ rules: rulesOf([], [ukgc], ['MGA']) })));
    expect(valueOf(notHeld, 'wagering_requirement')).toBe(35);
  });

  it('a rule on another basis is not applied: the value stays and the reason says why', async () => {
    const rules = rulesOf([
      ownRule('OWN-004', 'MAX_WAGERING', { max: 30, basis: 'deposit_and_bonus' }),
    ]);
    const g = BONUS_LINE(generate(input({ rules })));
    expect(valueOf(g, 'wagering_requirement')).toBe(35);
    const reason = reasonAt(g, 0, 'wagering_requirement');
    expect(reason).toMatchObject({ kind: 'rule', rule_id: 'OWN-004', applied: false, before: 35 });
    expect(reason?.text).toContain('your rule OWN-004');
    expect(reason?.text).toContain('cannot be converted');
    // The check still runs and does not pass it.
    expect(await outcomeOf(g.promotion, rules, 'OWN-004')).toBe('not_assessed');
  });

  it('a rule limited to other products does not touch a casino draft', () => {
    const rules = rulesOf([
      ownRule('OWN-003', 'MAX_WAGERING', { max: 30 }, { verticals: ['sports'] }),
    ]);
    expect(valueOf(BONUS_LINE(generate(input({ rules }))), 'wagering_requirement')).toBe(35);
  });
});

describe('rule repair: PROHIBITED_PHRASE', () => {
  const banning = (...patterns: string[]) =>
    rulesOf([ownRule('OWN-005', 'PROHIBITED_PHRASE', { patterns })]);

  it('takes a word out of the generator prose and the name, and says so', async () => {
    const rules = banning('\\bqualifying\\b', '\\boffer\\b');
    const before = BONUS_LINE(generate(input()));
    expect(before.promotion.raw_text).toContain('make a qualifying deposit');
    expect(before.promotion.name).toContain('offer');
    const g = BONUS_LINE(generate(input({ rules })));
    expect(g.promotion.raw_text).not.toMatch(/\bqualifying\b|\boffer\b/i);
    expect(g.promotion.raw_text).toContain('make a deposit to have your deposit matched');
    expect(g.promotion.components[0]?.logic.attaches_to).toEqual({
      value: 'deposit',
      evidence: 'make a deposit',
    });
    // Every value and every value line is as it was.
    expect({ ...g.promotion.components[0], logic: undefined }).toEqual({
      ...before.promotion.components[0],
      logic: undefined,
    });
    const valueLines = (t: string) => t.split('\n').filter((l) => /^[A-Z][^:]*: .*\d/.test(l));
    expect(valueLines(g.promotion.raw_text)).toEqual(valueLines(before.promotion.raw_text));
    const reason = reasonAt(g, 'promotion', 'raw_text');
    expect(reason).toMatchObject({ kind: 'rule', rule_id: 'OWN-005', applied: true });
    expect(reason?.kind === 'rule' && reason.removed).toEqual(['qualifying', 'offer']);
    expect(reason?.text).toBe('Removed "qualifying", "offer" because of your rule OWN-005.');
    expect(await outcomeOf(g.promotion, rules, 'OWN-005')).toBe('no_breach');
    expectValid(g);
  });

  it.each([
    ['a value', '100%', 'match_percent'],
    ['a value', '\\b35x\\b', 'wagering_requirement'],
    ['a money value', '\\b20 GBP\\b', 'min_deposit'],
    ['a field label', '\\bfree\\b', 'spins_count'],
    ['the words a logic answer needs', '\\bbonus funds\\b', 'logic.reward_form'],
  ])(
    'never removes %s ("%s"): nothing changes, a reason says why, and the check flags it',
    async (_what, pattern) => {
      const rules = banning(pattern);
      const plain = generate(input());
      for (const [i, g] of generate(input({ rules })).entries()) {
        const was = plain[i] as GeneratedPromotion;
        if (!new RegExp(pattern, 'iu').test(was.promotion.raw_text)) continue;
        expect(g.promotion).toEqual(was.promotion);
        const notes = g.reasons.filter((r) => r.kind === 'rule' && r.rule_id === 'OWN-005');
        expect(notes).toHaveLength(1);
        expect(notes[0]).toMatchObject({ applied: false, at: 'promotion', field: 'raw_text' });
        expect(notes[0]?.text).toContain('cannot be removed without changing the offer');
        expect(await outcomeOf(g.promotion, rules, 'OWN-005')).toBe('breach');
      }
    },
  );

  it('a word in the prose and in a value line is not removed anywhere', () => {
    // "free" is in the name and the logic phrase, but also in the "Free spins" label.
    const g = SPINS_LINE(generate(input({ rules: banning('\\bfree\\b') })));
    expect(g.promotion.name).toContain('free');
    expect(g.promotion.raw_text).toContain('paid as free spins');
  });

  it('a draft without the words is not changed', () => {
    const g = SPINS_LINE(generate(input({ rules: banning('\\brisk-free\\b') })));
    expect(g).toEqual(SPINS_LINE(generate(input())));
  });

  it('never splits a hyphenated compound when the text is written again', () => {
    const g = SPINS_LINE(generate(input()));
    const patched = applyPatch(
      g.promotion,
      { ops: [{ op: 'set', at: 0, field: 'is_wager_free', value: true }] },
      { remove: ['free'] },
    );
    expect(patched.raw_text).toContain('Wager-free: yes.');
  });
});

describe('rule repair: REQUIRED_FIELD and CONDITIONAL_FIELD', () => {
  /** The bonus line with "new customers only" stated by two of the three competitors. */
  const stating: GenerationInput = input({
    competitors: COMPETITORS.map((c) => ({
      ...c,
      promotions: c.promotions.map((p) =>
        p.id === 'a1' || p.id === 'b1'
          ? { ...p, promotion: reparse({ ...p.promotion, new_customers_only: true }) }
          : p,
      ),
    })),
  });

  it('fills a required field from competitor values of the same line, and names the rule', async () => {
    const rules = rulesOf([
      ownRule('OWN-002', 'REQUIRED_FIELD', { required: [['new_customers_only']] }),
    ]);
    const plain = BONUS_LINE(generate(stating));
    expect(plain.promotion.new_customers_only).toBeUndefined();
    const g = BONUS_LINE(generate({ ...stating, rules }));
    expect(g.promotion.new_customers_only).toBe(true);
    const reason = reasonAt(g, 'promotion', 'new_customers_only');
    expect(reason).toMatchObject({ kind: 'rule', rule_id: 'OWN-002', applied: true, value: true });
    expect(reason?.kind === 'rule' && reason.sources?.map((s) => s.promotion_id)).toEqual([
      'a1',
      'b1',
    ]);
    expect(reason?.text).toContain('your rule OWN-002 asks for it');
    expect(reason?.text).toContain('from competitors');
    expect(await outcomeOf(g.promotion, rules, 'OWN-002')).toBe('no_breach');
    expectValid(g);
  });

  it('no competitor states it: the field stays missing, the reason asks the operator to fill it', async () => {
    const rules = rulesOf([ownRule('OWN-002', 'REQUIRED_FIELD', { required: [['expiry_days']] })]);
    const g = BONUS_LINE(generate(input({ rules })));
    expect(valueOf(g, 'expiry_days')).toBeUndefined();
    const reason = reasonAt(g, 0, 'expiry_days');
    expect(reason).toMatchObject({ kind: 'rule', rule_id: 'OWN-002', applied: false });
    expect(reason?.text).toBe(
      'Days to use it: your rule OWN-002 asks for this; no competitor states it, so fill it in.',
    );
    // Never invented, and the check still flags it.
    expect(await outcomeOf(g.promotion, rules, 'OWN-002')).toBe('breach');
  });

  it('a condition: when the "if" field is stated, a "then" field is filled from competitors', async () => {
    const rules = rulesOf([
      ownRule('OWN-006', 'CONDITIONAL_FIELD', {
        if: 'match_percent',
        then: ['new_customers_only'],
      }),
    ]);
    const g = BONUS_LINE(generate({ ...stating, rules }));
    expect(g.promotion.new_customers_only).toBe(true);
    expect(reasonAt(g, 'promotion', 'new_customers_only')).toMatchObject({
      kind: 'rule',
      rule_id: 'OWN-006',
      template: 'CONDITIONAL_FIELD',
      applied: true,
    });
    expect(await outcomeOf(g.promotion, rules, 'OWN-006')).toBe('no_breach');
  });

  it('a starter lineup has no competitor to fill from: each missing field is named', () => {
    const rules = rulesOf([ownRule('OWN-002', 'REQUIRED_FIELD', { required: [['expiry_days']] })]);
    const out = generate(input({ competitors: [], rules }));
    expect(out.length).toBeGreaterThan(0);
    for (const g of out) {
      expect(reasonAt(g, 0, 'expiry_days')).toMatchObject({ kind: 'rule', applied: false });
    }
  });
});

describe('rule repair: bounded and honest', () => {
  it('every rule reason cites a rule of the rule set passed in', () => {
    const internal = [
      ownRule('OWN-002', 'REQUIRED_FIELD', { required: [['expiry_days'], ['min_deposit']] }),
      ownRule('OWN-003', 'MAX_WAGERING', { max: 30 }),
      ownRule('OWN-005', 'PROHIBITED_PHRASE', { patterns: ['\\bfree\\b', '\\bbonus\\b'] }),
    ];
    const rules = rulesOf(internal);
    const ids = new Set(rules.ruleset.rules.map((r) => r.id));
    const all = (reasons: readonly Reason[]): Reason[] =>
      reasons.flatMap((r) => [
        r,
        ...('previous' in r && r.previous !== undefined ? all([r.previous]) : []),
      ]);
    for (const stance of ['conservative', 'aggressive'] as const) {
      const out = generate(input({ rules, settings: { count: 5, verticals: ['casino'], stance } }));
      for (const g of out) {
        expectValid(g);
        for (const r of all(g.reasons)) if (r.kind === 'rule') expect(ids).toContain(r.rule_id);
      }
    }
  });

  it('is deterministic', () => {
    const rules = rulesOf([ownRule('OWN-003', 'MAX_WAGERING', { max: 30 })]);
    expect(generate(input({ rules }))).toEqual(generate(input({ rules })));
  });

  it('judgement rules and the terms link are never repaired: the draft is the same without them', () => {
    const rules = rulesOf([
      ownRule('OWN-009', 'TERMS_REACHABLE', {}),
      ownRule('OWN-010', 'COPY_JUDGEMENT', {}),
    ]);
    expect(generate(input({ rules }))).toEqual(generate(input()));
  });
});

describe('generation limits', () => {
  const withLimits = (limits: GenerationLimits, over: Partial<GenerationInput> = {}) =>
    generate(input({ limits, ...over }));

  it('lowest wagering raises a lower stance value, and says so', () => {
    const g = BONUS_LINE(withLimits({ min_wagering: 38 }));
    expect(valueOf(g, 'wagering_requirement')).toBe(38);
    const reason = reasonAt(g, 0, 'wagering_requirement');
    expect(reason).toMatchObject({
      kind: 'limit',
      limit: 'min_wagering',
      applied: true,
      before: 35,
      value: 38,
      previous: { kind: 'value' },
    });
    expect(reason?.text).toBe(
      'Wagering requirement 38x: raised to 38x by your generation limit (lowest wagering); from competitors it would be 35x.',
    );
    expectValid(BONUS_LINE(withLimits({ min_wagering: 38 })));
  });

  it('highest wagering, match percent, bonus amount and free spins lower a higher value', () => {
    const bonus = BONUS_LINE(
      withLimits({
        max_wagering: 32,
        max_match_percent: 90,
        max_bonus: { amount: 80, currency: 'GBP' },
      }),
    );
    expect(valueOf(bonus, 'wagering_requirement')).toBe(32);
    expect(valueOf(bonus, 'match_percent')).toBe(90);
    expect(valueOf(bonus, 'max_bonus')).toBe(80);
    expect(reasonAt(bonus, 0, 'max_bonus')?.text).toBe(
      'Maximum bonus 80 GBP: lowered to 80 GBP by your generation limit (highest bonus amount); from competitors it would be 100 GBP.',
    );
    const aggressive = {
      settings: { count: 5, verticals: ['casino'], stance: 'aggressive' },
    } as const;
    const spins = SPINS_LINE(withLimits({ max_free_spins: 30 }, aggressive));
    expect(valueOf(spins, 'spins_count')).toBe(30);
    expect(reasonAt(spins, 0, 'spins_count')).toMatchObject({ kind: 'limit', before: 55 });
  });

  it('a value already within every limit keeps its competitor reason', () => {
    const g = BONUS_LINE(withLimits({ min_wagering: 10, max_wagering: 50, max_free_spins: 5 }));
    expect(reasonAt(g, 0, 'wagering_requirement')?.kind).toBe('value');
  });

  it('a bonus limit in another currency is not applied, and the reason says so', () => {
    const g = BONUS_LINE(withLimits({ max_bonus: { amount: 80, currency: 'EUR' } }));
    expect(valueOf(g, 'max_bonus')).toBe(100);
    const reason = reasonAt(g, 0, 'max_bonus');
    expect(reason).toMatchObject({ kind: 'limit', applied: false, before: 100, value: 100 });
    expect(reason?.text).toContain('is in EUR');
    expect(reason?.text).toContain('not applied');
  });

  it('a limit never adds a value the competitors do not state', () => {
    const g = SPINS_LINE(withLimits({ min_wagering: 20 }));
    expect(valueOf(g, 'wagering_requirement')).toBeUndefined();
  });

  it('rules beat limits: a lowest wagering above a rule maximum gives the rule maximum', async () => {
    const rules = rulesOf([ownRule('OWN-003', 'MAX_WAGERING', { max: 35 })]);
    const g = BONUS_LINE(withLimits({ min_wagering: 40 }, { rules }));
    expect(valueOf(g, 'wagering_requirement')).toBe(35);
    const reason = reasonAt(g, 0, 'wagering_requirement');
    expect(reason).toMatchObject({
      kind: 'rule',
      rule_id: 'OWN-003',
      before: 40,
      value: 35,
      previous: { kind: 'limit', limit: 'min_wagering', value: 40 },
    });
    expect(reason?.text).toBe(
      'Wagering requirement 35x: limited to 35x by your rule OWN-003 (your generation limit asked for at least 40x; a rule is stronger than a limit).',
    );
    expect(await outcomeOf(g.promotion, rules, 'OWN-003')).toBe('no_breach');
  });
});

describe('generate for one line', () => {
  const lines = generate(input());
  const spinsLine = SPINS_LINE(lines).origin;

  it('returns one promotion for the line, with its origin and reasons', () => {
    const g = generateLine({ ...input(), line: spinsLine });
    expect(g).toEqual(SPINS_LINE(lines));
    expect(g.origin).toEqual({ ...spinsLine, kind: 'gap', covered_by: 2 });
    expect(rowOf(g.promotion.components[0]?.logic ?? {})).toBe(spinsLine.row);
  });

  it('a line the operator already covers is generated too, as a common line', () => {
    const own = [promo('Our welcome', 'casino', DEPOSIT_BONUS, { match_percent: 100 })];
    const bonusLine = BONUS_LINE(lines).origin;
    const g = generateLine({ ...input({ own }), line: bonusLine });
    expect(g.origin).toMatchObject({ kind: 'common', row: bonusLine.row, covered_by: 3 });
  });

  it('applies limits and rules like a full batch', () => {
    const rules = rulesOf([ownRule('OWN-003', 'MAX_WAGERING', { max: 30 })]);
    const g = generateLine({
      ...input({ rules, limits: { max_match_percent: 90 } }),
      line: BONUS_LINE(lines).origin,
    });
    expect(valueOf(g, 'wagering_requirement')).toBe(30);
    expect(valueOf(g, 'match_percent')).toBe(90);
  });

  it('refuses a line no competitor covers, and a product the operator does not run', () => {
    const own = promo('Our cashback', 'casino', DEPOSIT_SPINS);
    expect(() =>
      generateLine({ ...input(), line: { vertical: 'casino', row: 'cashback', form: 'cash' } }),
    ).toThrow(/no competitor/);
    expect(() =>
      generateLine({ ...input({ own: [own] }), line: { ...spinsLine, vertical: 'sports' } }),
    ).toThrow();
  });

  it('the text of a one-line promotion follows its fields', () => {
    const g = generateLine({ ...input(), line: spinsLine });
    expect(g.promotion.raw_text).toBe(
      renderTerms({
        ...g.promotion,
        components: g.promotion.components.map((c) => ({
          ...c,
          logic: Object.fromEntries(Object.entries(c.logic).map(([q, a]) => [q, a.value])),
        })),
      }),
    );
  });
});

describe('parseTargetLine: a line from outside is checked and kept to its three keys', () => {
  it('keeps vertical, row and form only', () => {
    expect(
      parseTargetLine({ vertical: 'casino', row: 'deposit_offer', form: 'bonus', extra: 1 }),
    ).toEqual({ vertical: 'casino', row: 'deposit_offer', form: 'bonus' });
    expect(parseTargetLine({ vertical: 'casino', row: 'cashback', form: 'not_stated' })).toEqual({
      vertical: 'casino',
      row: 'cashback',
      form: 'not_stated',
    });
  });

  it('refuses an unknown product, row or form, and anything that is not a line', () => {
    for (const bad of [
      { vertical: 'multi', row: 'cashback', form: 'cash' },
      { vertical: 'casino', row: 'unclassified', form: 'cash' },
      { vertical: 'casino', row: 'nope', form: 'cash' },
      { vertical: 'casino', row: 'cashback', form: 'gold' },
      'casino',
      null,
    ]) {
      expect(() => parseTargetLine(bad), JSON.stringify(bad)).toThrow();
    }
  });
});

describe('review fixes: fills that never contradict the draft, one note per rule', () => {
  /** Wagering stated by x without a basis; y is wager-free on no basis. */
  const mixed: GenerationInput = input({
    competitors: [
      {
        id: 'x',
        label: 'x.example',
        presence: { casino: 'present' },
        promotions: [
          {
            id: 'x1',
            promotion: promo(
              'X welcome',
              'casino',
              DEPOSIT_BONUS,
              { match_percent: 100, wagering_requirement: 40 },
              { currency: 'GBP' },
            ),
          },
        ],
      },
      {
        id: 'y',
        label: 'y.example',
        presence: { casino: 'present' },
        promotions: [
          {
            id: 'y1',
            promotion: promo(
              'Y welcome',
              'casino',
              DEPOSIT_BONUS,
              { match_percent: 100, is_wager_free: true, wagering_applies_to: 'none' },
              { currency: 'GBP' },
            ),
          },
          {
            id: 'y2',
            promotion: promo(
              'Y reload',
              'casino',
              DEPOSIT_BONUS,
              { match_percent: 50, is_wager_free: true, wagering_applies_to: 'none' },
              { currency: 'GBP' },
            ),
          },
        ],
      },
    ],
  });

  it('a draft with a multiplier never gets "none" as its basis, nor wager-free', () => {
    const rules = rulesOf([
      ownRule('OWN-020', 'REQUIRED_FIELD', {
        required: [['wagering_applies_to'], ['is_wager_free']],
      }),
    ]);
    const g = BONUS_LINE(generate({ ...mixed, rules }));
    expect(valueOf(g, 'wagering_requirement')).toBe(40);
    expect(valueOf(g, 'wagering_applies_to')).toBeUndefined();
    expect(valueOf(g, 'is_wager_free')).toBeUndefined();
    expect(reasonAt(g, 0, 'wagering_applies_to')?.text).toContain('no competitor states it');
  });

  it('a repair that fails in two rounds is said once', () => {
    const rules = rulesOf([
      ownRule('OWN-005', 'PROHIBITED_PHRASE', { patterns: ['\\bbonus funds\\b'] }),
      ownRule('OWN-003', 'MAX_WAGERING', { max: 30 }),
    ]);
    const g = BONUS_LINE(generate(input({ rules })));
    expect(valueOf(g, 'wagering_requirement')).toBe(30);
    expect(g.reasons.filter((r) => r.kind === 'rule' && r.rule_id === 'OWN-005')).toHaveLength(1);
  });

  it('two rules asking for the same missing field each get their note', () => {
    const rules = rulesOf([
      ownRule('OWN-002', 'REQUIRED_FIELD', { required: [['expiry_days']] }),
      ownRule('OWN-007', 'REQUIRED_FIELD', { required: [['expiry_days']] }),
    ]);
    const g = BONUS_LINE(generate(input({ rules })));
    const notes = g.reasons.filter((r) => r.at === 0 && r.field === 'expiry_days');
    expect(notes.map((r) => r.kind === 'rule' && r.rule_id)).toEqual(['OWN-002', 'OWN-007']);
  });
});
