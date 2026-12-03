import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { consensus } from './consensus.ts';

const ans = (value: string, evidence = value) => ({ value, evidence });
const deposit = {
  attaches_to: ans('deposit'),
  effect: ans('deposit_match'),
  reward_form: ans('bonus'),
};
const spins = {
  attaches_to: ans('deposit'),
  effect: ans('reward'),
  reward_form: ans('free_spins'),
};
const cashback = { attaches_to: ans('play'), effect: ans('share_back') };

const WORDS = 'deposit deposit_match bonus reward free_spins play share_back any_result';
const reparse = (p: ParsedPromotion | undefined) =>
  parsePromotion(Object.fromEntries(Object.entries(p ?? {}).filter(([k]) => k !== 'verticals')));
const promo = (name: string, components: Record<string, unknown>[], extra = {}): ParsedPromotion =>
  parsePromotion({ name, raw_text: `${name}: ${WORDS}`, components, ...extra });

describe('consensus', () => {
  it('keeps a field only when both passes give it, with the value of the first pass', () => {
    const a = promo(
      'Welcome',
      [{ vertical: 'casino', logic: deposit, match_percent: 100, max_bonus: 200 }],
      {
        min_deposit: 20,
        currency: 'EUR',
      },
    );
    const b = promo(
      'Welcome',
      [{ vertical: 'casino', logic: deposit, match_percent: 100, expiry_days: 7 }],
      {
        min_deposit: 10,
      },
    );
    const { promotions, dropped } = consensus([a], [b]);
    expect(promotions).toHaveLength(1);
    const [p] = promotions;
    expect(p?.min_deposit).toBe(20);
    expect(p?.currency).toBeUndefined();
    expect(p?.components[0]).toMatchObject({ match_percent: 100 });
    expect(p?.components[0]?.max_bonus).toBeUndefined();
    expect(p?.components[0]?.expiry_days).toBeUndefined();
    expect(dropped).toEqual(['Welcome/currency', 'Welcome/components[0].max_bonus']);
  });

  it('drops a component that has no partner of the same row in the other pass', () => {
    const a = promo('Offer', [
      { vertical: 'casino', logic: deposit, match_percent: 100 },
      { vertical: 'casino', logic: spins, spins_count: 50 },
    ]);
    const b = promo('Offer', [{ vertical: 'casino', logic: deposit, match_percent: 100 }]);
    const { promotions, dropped } = consensus([a], [b]);
    expect(promotions[0]?.components).toHaveLength(1);
    expect(dropped).toContain('Offer/components[1]');
  });

  it('keeps the first pass of a promotion whose components never pair, and names it unsure', () => {
    // Seen live (manual run 1): one pass read a deposit match, the other a cashback. Dropping the
    // promotion lost two whole offers in the S03b live run 1 (2026-12-03); the owner chose to keep
    // the first reading and report it as unsure instead.
    const a = promo('Captain', [{ vertical: 'casino', logic: deposit, match_percent: 100 }]);
    const b = promo('Captain', [{ vertical: 'casino', logic: cashback }]);
    const { promotions, dropped, unsure } = consensus([a], [b]);
    expect(promotions).toEqual([a]);
    expect(dropped).toEqual([]);
    expect(unsure).toEqual(['Captain']);
  });

  it('keeps every field of the first pass in paired components with fields "first"', () => {
    const a = promo(
      'Welcome',
      [
        { vertical: 'casino', logic: { ...deposit }, match_percent: 100, max_bonus: 200 },
        { vertical: 'casino', logic: spins, spins_count: 50 },
      ],
      { min_deposit: 20, currency: 'EUR' },
    );
    const b = promo(
      'Welcome',
      [
        {
          vertical: 'casino',
          logic: {
            attaches_to: deposit.attaches_to,
            effect: deposit.effect,
            reward_form: deposit.reward_form,
          },
          match_percent: 100,
        },
      ],
      { min_deposit: 10 },
    );
    const { promotions, dropped } = consensus([a], [b], { fields: 'first' });
    const [p] = promotions;
    expect(p?.currency).toBe('EUR');
    expect(p?.min_deposit).toBe(20);
    expect(p?.components).toHaveLength(1);
    expect(p?.components[0]?.max_bonus).toBe(200);
    // the component only the first pass has is still dropped
    expect(dropped).toEqual(['Welcome/components[1]']);
  });

  it('keeps a logic answer only the first pass gives with fields "first"', () => {
    const a = promo('Cash', [
      { vertical: 'casino', logic: { ...cashback, earned_when: ans('any_result') } },
    ]);
    const b = promo('Cash', [{ vertical: 'casino', logic: cashback }]);
    const { promotions, dropped } = consensus([a], [b], { fields: 'first' });
    expect(promotions[0]?.components[0]?.logic.earned_when?.value).toBe('any_result');
    expect(dropped).toEqual([]);
  });

  it('counts as unsure only promotions both passes saw; one only the first pass gave is dropped, not unsure', () => {
    const a = promo('Big League', [{ vertical: 'casino', logic: cashback }]);
    const d = promo('D', [{ vertical: 'casino', logic: cashback }]);
    const c = promo('Other name', [{ vertical: 'casino', logic: cashback }]);
    expect(consensus([a, d], [c]).unsure).toEqual([]);
  });

  it('pairs components by row, the most agreeing pair first, not by list order', () => {
    const a = promo('Drops', [
      { vertical: 'casino', logic: cashback, cashback_percent: 10 },
      { vertical: 'casino', logic: cashback, cashback_percent: 20, max_amount: 50 },
    ]);
    const b = promo('Drops', [
      { vertical: 'casino', logic: cashback, cashback_percent: 20, max_amount: 50 },
      { vertical: 'casino', logic: cashback, cashback_percent: 10 },
    ]);
    const { promotions, dropped } = consensus([a], [b]);
    expect(promotions[0]?.components).toEqual(a.components);
    expect(dropped).toEqual([]);
  });

  it('drops a logic answer only one pass gives', () => {
    const a = promo('Cash', [
      { vertical: 'casino', logic: { ...cashback, earned_when: ans('any_result') } },
    ]);
    const b = promo('Cash', [{ vertical: 'casino', logic: cashback }]);
    const { promotions, dropped } = consensus([a], [b]);
    expect(promotions[0]?.components[0]?.logic.earned_when).toBeUndefined();
    expect(dropped).toEqual(['Cash/components[0].logic.earned_when']);
  });

  it('matches promotions by name, or by position when each pass has exactly one', () => {
    const a = promo('Big League', [{ vertical: 'casino', logic: cashback }]);
    const b = promo('BIG  league', [{ vertical: 'casino', logic: cashback }]);
    expect(consensus([a], [b]).promotions).toHaveLength(1);
    const c = promo('Other name', [{ vertical: 'casino', logic: cashback }]);
    expect(consensus([a], [c]).promotions[0]?.name).toBe('Big League');
    const d = promo('D', [{ vertical: 'casino', logic: cashback }]);
    const { promotions, dropped } = consensus([a, d], [c]);
    expect(promotions).toHaveLength(0);
    expect(dropped).toEqual(['Big League', 'D']);
  });

  it('removes a choice_group label left on one component and keeps labels canonical', () => {
    const a = promo('Pick', [
      { vertical: 'casino', logic: deposit, match_percent: 100, choice_group: 'A' },
      { vertical: 'casino', logic: spins, spins_count: 50, choice_group: 'A' },
      { vertical: 'casino', logic: cashback, choice_group: 'B' },
      { vertical: 'casino', logic: cashback, cashback_percent: 5, choice_group: 'B' },
    ]);
    const b = promo('Pick', [
      { vertical: 'casino', logic: deposit, match_percent: 100 },
      { vertical: 'casino', logic: cashback, choice_group: 'A' },
      { vertical: 'casino', logic: cashback, cashback_percent: 5, choice_group: 'A' },
    ]);
    const [p] = consensus([a], [b]).promotions;
    expect(p?.components.map((c) => c.choice_group)).toEqual([undefined, 'A', 'A']);
    expect(() => reparse(p)).not.toThrow();
  });

  it('returns valid ParsedPromotions', () => {
    const a = promo('Welcome', [{ vertical: 'casino', logic: deposit, match_percent: 100 }]);
    for (const p of consensus([a], [a]).promotions) expect(() => reparse(p)).not.toThrow();
  });
});
