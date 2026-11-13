import { describe, expect, it } from 'vitest';
import type { Product } from './catalogue.ts';
import {
  OTHER_TYPE,
  PRODUCTS,
  PROMOTION_TYPES,
  TYPE_GROUPS,
  VERTICALS,
  activeTypes,
} from './catalogue.ts';

describe('catalogue', () => {
  it('has the group sizes from decision 15', () => {
    expect(TYPE_GROUPS.cross).toHaveLength(15);
    expect(TYPE_GROUPS.sports).toHaveLength(11);
    expect(TYPE_GROUPS.casino).toHaveLength(10);
    expect(TYPE_GROUPS.live_casino).toHaveLength(2);
    expect(TYPE_GROUPS.poker).toHaveLength(3);
    expect(TYPE_GROUPS.bingo).toHaveLength(2);
    expect(PROMOTION_TYPES).toHaveLength(43);
    expect(new Set(PROMOTION_TYPES).size).toBe(43);
    expect(PROMOTION_TYPES).not.toContain(OTHER_TYPE);
  });

  it.each([
    ['cross', 'welcome_bonus'],
    ['cross', 'event_promotion'],
    ['sports', 'money_back_special'],
    ['sports', 'profit_boost_token'],
    ['casino', 'deposit_match_spins'],
    ['casino', 'free_play'],
    ['live_casino', 'game_show_promo'],
    ['poker', 'bad_beat_jackpot'],
    ['bingo', 'bingo_room_promo'],
  ] as const)('puts %s type %s in its taxonomy group', (group, type) => {
    expect(TYPE_GROUPS[group] as readonly string[]).toContain(type);
  });

  it('has the six taxonomy verticals plus multi (answer to Q1)', () => {
    expect(VERTICALS).toEqual([
      'sports',
      'casino',
      'live_casino',
      'poker',
      'bingo',
      'virtuals',
      'multi',
    ]);
  });

  it('has the five products from decision 2', () => {
    expect(PRODUCTS).toEqual(['sports_betting', 'casino', 'live_casino', 'poker', 'bingo']);
  });
});

describe('activeTypes', () => {
  it.each([
    [['sports_betting'], 26],
    [['casino'], 27],
    [['live_casino'], 17],
    [['sports_betting', 'casino'], 38],
    [['sports_betting', 'casino', 'live_casino', 'poker', 'bingo'], 43],
  ] as const)('activeTypes(%j) has %i types', (products, n) => {
    expect(activeTypes(products as readonly Product[]).size).toBe(n);
  });

  it('never lets a sports-only operator see casino, live, poker or bingo types', () => {
    const s = activeTypes(['sports_betting']);
    for (const t of [
      ...TYPE_GROUPS.casino,
      ...TYPE_GROUPS.live_casino,
      ...TYPE_GROUPS.poker,
      ...TYPE_GROUPS.bingo,
    ]) {
      expect(s.has(t), t).toBe(false);
    }
  });

  it('always includes every cross-vertical type', () => {
    for (const products of [['sports_betting'], ['bingo'], ['poker']] as const) {
      const s = activeTypes(products);
      for (const t of TYPE_GROUPS.cross) expect(s.has(t), t).toBe(true);
    }
  });

  it('gives a live-casino-only operator no casino-only types', () => {
    const s = activeTypes(['live_casino']);
    for (const t of TYPE_GROUPS.casino) expect(s.has(t), t).toBe(false);
    for (const t of TYPE_GROUPS.live_casino) expect(s.has(t), t).toBe(true);
  });

  it('rejects an empty product mix', () => {
    expect(() => activeTypes([])).toThrow();
  });
});
