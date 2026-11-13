import { describe, expect, expectTypeOf, it } from 'vitest';
import { ZodError, z } from 'zod';
import type { ParsedPromotion, PromotionRecord } from './index.ts';
import { componentSchema, parsePromotion, parsedPromotionInputSchema } from './index.ts';

/** decisions.md worked example. Component 1 vertical `multi` per the Q1 answer. */
const welcomePackage = {
  name: 'Welcome Package',
  raw_text: 'Welcome Package: 100% up to £100 + 50 spins + £10 free bet',
  min_deposit: 20,
  currency: 'GBP',
  new_customers_only: true,
  components: [
    {
      type: 'welcome_bonus',
      vertical: 'multi',
      match_percent: 100,
      max_bonus: 100,
      wagering_requirement: 35,
      wagering_applies_to: 'bonus',
    },
    {
      type: 'free_spins',
      vertical: 'casino',
      spins_count: 50,
      spin_value: 0.2,
      is_wager_free: true,
      max_win: 100,
    },
    {
      type: 'no_deposit_bonus',
      vertical: 'sports',
      reward_amount: 10,
      reward_form: 'free_bet',
      min_odds: 1.5,
      expiry_days: 7,
    },
  ],
};

/** A copy of obj without one key. */
function without(obj: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));
}

const cashbackOnly = {
  name: 'Cashback',
  raw_text: '10% back on net losses',
  components: [{ type: 'cashback', vertical: 'sports', cashback_percent: 10 }],
};

describe('parsePromotion', () => {
  it('parses the worked example and derives verticals in canonical order', () => {
    const p = parsePromotion(welcomePackage);
    expect(p.verticals).toEqual(['sports', 'casino', 'multi']);
    expect(p.components).toHaveLength(3);
    expect(p.min_deposit).toBe(20);
  });

  it('derives verticals without duplicates, whatever the component order', () => {
    const p = parsePromotion({
      ...welcomePackage,
      components: [
        { type: 'free_spins', vertical: 'casino' },
        { type: 'cashback', vertical: 'sports' },
        { type: 'reload_bonus', vertical: 'casino' },
      ],
    });
    expect(p.verticals).toEqual(['sports', 'casino']);
  });

  it('rejects verticals supplied as input', () => {
    expect(() => parsePromotion({ ...welcomePackage, verticals: ['sports'] })).toThrow(ZodError);
  });

  it('has no wagering_requirement key when none is stated', () => {
    const p = parsePromotion(cashbackOnly);
    expect(p.components).toHaveLength(1);
    expect(p.components[0]).not.toHaveProperty('wagering_requirement');
  });

  it('adds no promotion-level key the source did not state', () => {
    const p = parsePromotion(cashbackOnly);
    expect(Object.keys(p).sort()).toEqual(['components', 'name', 'raw_text', 'verticals']);
  });

  it.each([null, ''])('rejects %j as wagering filler', (v) => {
    const c = { ...cashbackOnly.components[0], wagering_requirement: v };
    expect(() => parsePromotion({ ...cashbackOnly, components: [c] })).toThrow(ZodError);
  });

  it.each([
    ['terms_url', null],
    ['currency', ''],
    ['country_restrictions', []],
    ['new_customers_only', undefined],
  ])('rejects promotion-level filler %s = %j', (field, v) => {
    expect(() => parsePromotion({ ...cashbackOnly, [field]: v })).toThrow(ZodError);
  });

  it('rejects a promotion with no components', () => {
    expect(() => parsePromotion({ ...cashbackOnly, components: [] })).toThrow(ZodError);
    expect(() => parsePromotion(without(cashbackOnly, 'components'))).toThrow(ZodError);
  });

  it('rejects a promotion with no raw_text or an empty raw_text', () => {
    expect(() => parsePromotion(without(cashbackOnly, 'raw_text'))).toThrow(ZodError);
    expect(() => parsePromotion({ ...cashbackOnly, raw_text: '' })).toThrow(ZodError);
    expect(() => parsePromotion({ ...cashbackOnly, raw_text: '   ' })).toThrow(ZodError);
  });

  it('rejects a promotion with no name', () => {
    expect(() => parsePromotion(without(cashbackOnly, 'name'))).toThrow(ZodError);
  });

  it('rejects min_deposit as text', () => {
    expect(() => parsePromotion({ ...welcomePackage, min_deposit: '20' })).toThrow(ZodError);
  });

  it('rejects an unknown promotion-level field', () => {
    expect(() => parsePromotion({ ...cashbackOnly, bonus_code: 'WELCOME' })).toThrow(ZodError);
  });

  it('accepts every stated promotion-level field', () => {
    const p = parsePromotion({
      ...cashbackOnly,
      terms_url: 'https://example.com/terms',
      min_deposit: 10,
      currency: 'EUR',
      new_customers_only: false,
      country_restrictions: ['GB', 'IE'],
    });
    expect(p.terms_url).toBe('https://example.com/terms');
    expect(p.country_restrictions).toEqual(['GB', 'IE']);
  });
});

describe('PromotionRecord', () => {
  it('wraps a ParsedPromotion with an id and timestamps', () => {
    expectTypeOf<PromotionRecord['promotion']>().toEqualTypeOf<ParsedPromotion>();
    expectTypeOf<PromotionRecord['id']>().toEqualTypeOf<string>();
    expectTypeOf<PromotionRecord['created_at']>().toEqualTypeOf<string>();
    expectTypeOf<PromotionRecord['updated_at']>().toEqualTypeOf<string>();
  });

  it('keeps ParsedPromotion free of id and timestamps', () => {
    expectTypeOf<ParsedPromotion>().not.toHaveProperty('id');
    expectTypeOf<ParsedPromotion>().not.toHaveProperty('created_at');
  });
});

describe('promotion dates (G2 item D)', () => {
  it('accepts a start and an end date', () => {
    const p = parsePromotion({ ...cashbackOnly, starts_on: '2026-11-02', ends_on: '2027-01-30' });
    expect(p.starts_on).toBe('2026-11-02');
    expect(p.ends_on).toBe('2027-01-30');
  });

  it('accepts a one-day promotion and a start date alone', () => {
    expect(() =>
      parsePromotion({ ...cashbackOnly, starts_on: '2026-11-02', ends_on: '2026-11-02' }),
    ).not.toThrow();
    expect(() => parsePromotion({ ...cashbackOnly, starts_on: '2026-07-21' })).not.toThrow();
  });

  it('rejects an end date before the start date', () => {
    expect(() =>
      parsePromotion({ ...cashbackOnly, starts_on: '2026-11-02', ends_on: '2026-11-01' }),
    ).toThrow(ZodError);
  });

  it('rejects a date that is not on the calendar', () => {
    expect(() => parsePromotion({ ...cashbackOnly, starts_on: '2026-02-30' })).toThrow(ZodError);
  });
});

describe('choice_group (G2 §2.3)', () => {
  const offer = (...labels: (string | undefined)[]) => ({
    name: 'Choose your welcome offer',
    raw_text: '£20 Bingo Bonus or 50 Free Spins, plus a £10 voucher',
    components: labels.map((label) => ({
      type: 'other',
      vertical: 'multi',
      unclassified_wording: 'reward',
      ...(label === undefined ? {} : { choice_group: label }),
    })),
  });

  const cashbackOffer = (...labels: (string | undefined)[]) => ({
    ...offer(),
    components: labels.map((label) => ({
      type: 'cashback',
      vertical: 'sports',
      ...(label === undefined ? {} : { choice_group: label }),
    })),
  });

  const message = (input: unknown): string => {
    try {
      parsePromotion(input);
      return '';
    } catch (error) {
      if (error instanceof ZodError) return z.prettifyError(error);
      throw error;
    }
  };

  it('accepts canonical groups with unlabelled components between them', () => {
    expect(() => parsePromotion(cashbackOffer('A', 'A'))).not.toThrow();
    expect(() => parsePromotion(cashbackOffer('A', 'A', undefined, 'B', 'B'))).not.toThrow();
  });

  it('rejects a first label that is not A', () => {
    expect(message(cashbackOffer('B', 'B'))).toContain('"B"');
  });

  it('rejects a skipped label', () => {
    expect(message(cashbackOffer('A', 'A', 'C', 'C'))).toContain('"C"');
  });

  it('rejects a label used by one component only', () => {
    expect(message(cashbackOffer('A'))).toContain('"A"');
  });

  it('rejects a label that is not a capital letter', () => {
    expect(message(cashbackOffer('x', 'x'))).toContain('"x"');
  });

  it('rejects more than 26 choice groups, because labels run A to Z', () => {
    const labels = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].flatMap((l) => [l, l]);
    expect(() => parsePromotion(cashbackOffer(...labels))).not.toThrow();
    expect(message(cashbackOffer(...labels, '[', '['))).toContain('at most 26');
  });

  it('allows choice_group on other, because a choice is about structure, not type', () => {
    expect(() => parsePromotion(offer('A', 'A', undefined))).not.toThrow();
  });
});

describe('error reporting (G2 review)', () => {
  const issuesOf = (input: unknown): string[] => {
    const result = parsedPromotionInputSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((i) => i.path.join('.'));
  };
  const broken = { type: 'cashback', vertical: 'sports', cashback_percent: '10' };

  it('reports a bad date order together with an invalid component', () => {
    const paths = issuesOf({
      ...cashbackOnly,
      components: [broken],
      starts_on: '2026-11-02',
      ends_on: '2026-11-01',
    });
    expect(paths).toContain('ends_on');
    expect(paths.some((p) => p.startsWith('components.0'))).toBe(true);
  });

  it('reports a bad choice_group label together with an invalid component', () => {
    const paths = issuesOf({
      ...cashbackOnly,
      components: [
        broken,
        { type: 'cashback', vertical: 'sports', choice_group: 'B' },
        { type: 'cashback', vertical: 'sports', choice_group: 'B' },
      ],
    });
    expect(paths).toContain('components.1.choice_group');
    expect(paths.some((p) => p.startsWith('components.0'))).toBe(true);
  });

  it('reports a field set twice in levels together with a wrong-typed field', () => {
    const result = componentSchema.safeParse({
      type: 'free_spins',
      vertical: 'casino',
      spin_value: 'ten pence',
      spins_count: 20,
      levels: [
        { condition: 'Deposit £20', spins_count: 20 },
        { condition: 'Deposit £50', spins_count: 60 },
      ],
    });
    const paths = result.success ? [] : result.error.issues.map((i) => i.path.join('.'));
    expect(paths).toContain('spin_value');
    expect(paths).toContain('levels.0.spins_count');
  });
});
