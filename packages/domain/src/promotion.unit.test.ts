import { describe, expect, expectTypeOf, it } from 'vitest';
import { ZodError } from 'zod';
import type { ParsedPromotion, PromotionRecord } from './index.ts';
import { parsePromotion } from './index.ts';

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
