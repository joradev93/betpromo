/**
 * A draft the AI creates from a base promotion after a discussed change (S10h spec §2 goal 7,
 * §7.3): only the base's components on the line, only the fields the spec allows, every value
 * naming its source, the operator's limits applied.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { BaseRef } from './base-draft.ts';
import { draftFromBase } from './base-draft.ts';
import type { GeneratedPromotion, Reason, TargetLine } from './types.ts';

const LINE: TargetLine = { vertical: 'casino', row: 'signup_reward', form: 'free_spins' };

const competitorBase: ParsedPromotion = parsePromotion({
  name: 'Totally Welcome',
  raw_text:
    'Totally Welcome\nRegister now and receive 70 free spins. Wagering 50x. Live casino deposit match bonus.',
  currency: 'AMD',
  terms_url: 'https://rival.example/terms',
  starts_on: '2026-11-13',
  ends_on: '2026-12-31',
  country_restrictions: ['Armenian phone numbers only'],
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'registration', evidence: 'Register now' },
        effect: { value: 'reward', evidence: 'receive 70 free spins' },
        reward_form: { value: 'free_spins', evidence: 'free spins' },
      },
      spins_count: 70,
      spin_value: 90,
      wagering_requirement: 50,
    },
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'deposit', evidence: 'deposit' },
        effect: { value: 'deposit_match', evidence: 'match' },
        reward_form: { value: 'bonus', evidence: 'bonus' },
      },
      match_percent: 100,
    },
  ],
});

const RIVAL: BaseRef = {
  party: 'competitor',
  promotion_id: 'p-1',
  promotion_name: 'Totally Welcome',
  label: 'rival.example',
};

const ownBase: ParsedPromotion = parsePromotion({
  name: 'Our welcome',
  raw_text: 'Our welcome\nSign up and get 50 free spins. New players only. Deposit 1000.',
  currency: 'AMD',
  min_deposit: 1000,
  new_customers_only: true,
  starts_on: '2026-01-01',
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'registration', evidence: 'Sign up' },
        effect: { value: 'reward', evidence: 'get 50 free spins' },
        reward_form: { value: 'free_spins', evidence: 'free spins' },
      },
      spins_count: 50,
    },
  ],
});
const OURS: BaseRef = {
  party: 'own',
  promotion_id: 'own-1',
  promotion_name: 'Our welcome',
  label: 'you',
};

const setSpins = (n: number) => ({
  ops: [{ op: 'set' as const, at: 0, field: 'spins_count', value: n }],
});

function made(r: GeneratedPromotion | { refused: string }): GeneratedPromotion {
  if ('refused' in r) throw new Error(r.refused);
  return r;
}

const reasonOf = (g: GeneratedPromotion, at: Reason['at'], field: string) =>
  g.reasons.find((r) => r.at === at && r.field === field);

describe('draftFromBase', () => {
  it("never carries a competitor's name, terms link, dates or restrictions", () => {
    const g = made(
      draftFromBase({
        base: competitorBase,
        ref: RIVAL,
        line: LINE,
        patch: setSpins(80),
        coveredBy: 1,
      }),
    );
    expect(g.promotion.name).toBe('Reward for signing up · free spins (Casino)');
    expect(g.promotion.terms_url).toBeUndefined();
    expect(g.promotion.starts_on).toBeUndefined();
    expect(g.promotion.ends_on).toBeUndefined();
    expect(g.promotion.country_restrictions).toBeUndefined();
    expect(g.promotion.currency).toBe('AMD');
  });

  it('copies only the components on the line', () => {
    const g = made(
      draftFromBase({
        base: competitorBase,
        ref: RIVAL,
        line: LINE,
        patch: setSpins(80),
        coveredBy: 1,
      }),
    );
    expect(g.promotion.components).toHaveLength(1);
    expect(g.promotion.components[0]?.spin_value).toBe(90);
    expect('match_percent' in (g.promotion.components[0] ?? {})).toBe(false);
  });

  it('keeps the eligibility terms and the dates of your own promotion', () => {
    // Second user test, 2026-12-02: a draft from your own promotion lost its start and end dates.
    const g = made(
      draftFromBase({ base: ownBase, ref: OURS, line: LINE, patch: setSpins(60), coveredBy: 1 }),
    );
    expect(g.promotion.min_deposit).toBe(1000);
    expect(g.promotion.new_customers_only).toBe(true);
    expect(g.promotion.starts_on).toBe('2026-01-01');
    expect(reasonOf(g, 'promotion', 'starts_on')).toMatchObject({
      kind: 'base',
      value: '2026-01-01',
    });
  });

  it('refuses a draft with no discussed change', () => {
    const r = draftFromBase({
      base: ownBase,
      ref: OURS,
      line: LINE,
      patch: { ops: [] },
      coveredBy: 1,
    });
    expect(r).toHaveProperty('refused');
  });

  it('refuses a base with no component on the line', () => {
    const other: TargetLine = { vertical: 'casino', row: 'cashback', form: 'cash' };
    const r = draftFromBase({
      base: ownBase,
      ref: OURS,
      line: other,
      patch: setSpins(60),
      coveredBy: 1,
    });
    expect(r).toHaveProperty('refused');
  });

  it('refuses a change that is not valid', () => {
    const bad = { ops: [{ op: 'set' as const, at: 5, field: 'spins_count', value: 60 }] };
    const r = draftFromBase({ base: ownBase, ref: OURS, line: LINE, patch: bad, coveredBy: 1 });
    expect(r).toHaveProperty('refused');
  });

  it('names the source of every value: the base, or the chat for a changed one', () => {
    const g = made(
      draftFromBase({
        base: competitorBase,
        ref: RIVAL,
        line: LINE,
        patch: setSpins(80),
        coveredBy: 1,
      }),
    );
    expect(reasonOf(g, 0, 'spins_count')?.kind).toBe('edited');
    const spin = reasonOf(g, 0, 'spin_value');
    expect(spin?.kind).toBe('base');
    expect(spin?.kind === 'base' ? spin.source : undefined).toEqual(RIVAL);
    expect(reasonOf(g, 0, 'logic.reward_form')?.kind).toBe('base');
    expect(reasonOf(g, 'promotion', 'currency')?.kind).toBe('base');
  });

  it("applies the operator's limits to a copied value", () => {
    const g = made(
      draftFromBase({
        base: competitorBase,
        ref: RIVAL,
        line: LINE,
        patch: setSpins(80),
        coveredBy: 1,
        limits: { max_wagering: 35 },
      }),
    );
    expect(g.promotion.components[0]?.wagering_requirement).toBe(35);
    expect(reasonOf(g, 0, 'wagering_requirement')?.kind).toBe('limit');
  });

  it('records that the chat made it, from which base', () => {
    const g = made(
      draftFromBase({ base: ownBase, ref: OURS, line: LINE, patch: setSpins(60), coveredBy: 2 }),
    );
    expect(g.origin).toEqual({ kind: 'chat', ...LINE, covered_by: 2, base: OURS });
  });

  it('renders terms whose every evidence is in the text', () => {
    const g = made(
      draftFromBase({
        base: competitorBase,
        ref: RIVAL,
        line: LINE,
        patch: setSpins(80),
        coveredBy: 1,
      }),
    );
    // `verticals` is derived, never stated: the stored promotion is read back without it.
    const stated: Record<string, unknown> = { ...g.promotion };
    delete stated['verticals'];
    expect(() => parsePromotion(stated)).not.toThrow();
  });
});

describe('the change names components as the base numbers them (final review)', () => {
  // The base's component 0 is on another line; component 1 is on this one.
  const mixed = parsePromotion({
    name: 'Mixed',
    raw_text: 'Mixed\nDeposit to get a match bonus. Register now and receive 70 free spins.',
    currency: 'AMD',
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'deposit', evidence: 'Deposit' },
          effect: { value: 'deposit_match', evidence: 'get a match' },
          reward_form: { value: 'bonus', evidence: 'bonus' },
        },
        match_percent: 100,
      },
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'registration', evidence: 'Register now' },
          effect: { value: 'reward', evidence: 'receive 70 free spins' },
          reward_form: { value: 'free_spins', evidence: 'free spins' },
        },
        spins_count: 70,
      },
    ],
  });
  const ref: BaseRef = { party: 'own', promotion_id: 'm', promotion_name: 'Mixed', label: 'you' };

  it("applies a change at the base's component number to that component", () => {
    const g = made(
      draftFromBase({
        base: mixed,
        ref,
        line: LINE,
        patch: { ops: [{ op: 'set', at: 1, field: 'spins_count', value: 90 }] },
        coveredBy: 1,
      }),
    );
    expect(g.promotion.components).toHaveLength(1);
    expect(g.promotion.components[0]?.spins_count).toBe(90);
  });

  it('refuses a change to a component that is not on this line', () => {
    const r = draftFromBase({
      base: mixed,
      ref,
      line: LINE,
      patch: { ops: [{ op: 'set', at: 0, field: 'match_percent', value: 120 }] },
      coveredBy: 1,
    });
    expect(r).toHaveProperty('refused');
  });
});

describe("a generator base keeps the generator's reasons (final review)", () => {
  it('names the competitor and stance behind a copied value, not "the generated draft"', () => {
    const generatorReason: Reason = {
      kind: 'value',
      at: 0,
      field: 'spin_value',
      value: 90,
      stance: 'conservative',
      rule: 'median',
      sources: [],
      decisive: [],
      alternative: { stance: 'aggressive', value: 99 },
      text: 'Middle value, from rival.example',
    };
    const g = made(
      draftFromBase({
        base: competitorBase,
        ref: { party: 'generator', label: 'generator' },
        baseReasons: [generatorReason],
        line: LINE,
        patch: setSpins(80),
        coveredBy: 1,
      }),
    );
    expect(reasonOf(g, 0, 'spin_value')).toEqual(generatorReason);
    // A value the generator gave no reason for still names its base.
    expect(reasonOf(g, 0, 'wagering_requirement')?.kind).toBe('base');
  });
});
