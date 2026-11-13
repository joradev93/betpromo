import { describe, expect, it } from 'vitest';
import type { PromotionType, Vertical } from './catalogue.ts';
import { PROMOTION_TYPES, TYPE_GROUPS, VERTICALS } from './catalogue.ts';
import { SAMPLE } from './field-kinds.ts';
import { COMMON_COMPONENT_FIELDS, TYPE_FIELDS } from './fields.ts';
import { componentSchema } from './schema.ts';

/** A vertical each type is allowed in (Q2 rule): cross types use sports here. */
function allowedVertical(type: PromotionType): Vertical {
  if ((TYPE_GROUPS.casino as readonly string[]).includes(type)) return 'casino';
  if ((TYPE_GROUPS.live_casino as readonly string[]).includes(type)) return 'live_casino';
  if ((TYPE_GROUPS.poker as readonly string[]).includes(type)) return 'poker';
  if ((TYPE_GROUPS.bingo as readonly string[]).includes(type)) return 'bingo';
  return 'sports';
}

const samplesFor = (fields: Record<string, string>) =>
  Object.fromEntries(Object.entries(fields).map(([f, k]) => [f, SAMPLE[k as keyof typeof SAMPLE]]));

const sampleComponent = (type: PromotionType) => ({
  type,
  vertical: allowedVertical(type),
  ...samplesFor(COMMON_COMPONENT_FIELDS),
  ...samplesFor(TYPE_FIELDS[type]),
});

const accepts = (c: unknown) => componentSchema.safeParse(c).success;

describe('field tables', () => {
  it('has a field table entry for all 43 types and nothing else', () => {
    expect(Object.keys(TYPE_FIELDS).sort()).toEqual([...PROMOTION_TYPES].sort());
  });

  it('lists the taxonomy common component fields plus min_stake and max_stake', () => {
    expect(Object.keys(COMMON_COMPONENT_FIELDS).sort()).toEqual(
      [
        'min_stake',
        'max_stake',
        'wagering_requirement',
        'wagering_applies_to',
        'game_contribution',
        'is_wager_free',
        'max_win',
        'min_odds',
        'expiry_days',
        'eligible_sports',
        'eligible_games',
        'recurrence',
        'recurrence_day',
        'payout_form',
      ].sort(),
    );
  });

  it.each([
    ['welcome_bonus', ['match_percent', 'max_bonus', 'deposits_covered']],
    ['cashback', ['cashback_percent', 'max_amount', 'basis', 'settlement_period']],
    ['acca_boost', ['min_legs', 'boost_percent', 'min_odds_per_leg', 'max_payout', 'boost_ladder']],
    [
      'free_spins',
      ['spins_count', 'spin_value', 'eligible_games', 'deposit_required', 'spins_per_day'],
    ],
    ['bad_beat_jackpot', ['qualifying_hand', 'jackpot_share', 'current_value']],
    ['free_bingo_tickets', ['tickets_count', 'room', 'schedule', 'ticket_value']],
  ] as const)('%s has exactly the taxonomy fields', (type, fields) => {
    expect(Object.keys(TYPE_FIELDS[type]).sort()).toEqual([...fields].sort());
  });

  it.each([
    ['match_percent', 'percent'],
    ['wagering_requirement', 'multiplier'],
    ['boosted_odds', 'odds'],
    ['spins_count', 'count'],
    ['reward_form', 'payout_form'],
    ['basis', 'cashback_basis'],
    ['deposits_covered', 'deposit_tiers'],
    ['reward_range', 'money_range'],
    ['draw_date', 'date'],
    ['scoring_mechanic', 'text'],
  ] as const)('%s has kind %s (D1)', (field, kind) => {
    const all: Record<string, string> = { ...COMMON_COMPONENT_FIELDS };
    for (const t of PROMOTION_TYPES) Object.assign(all, TYPE_FIELDS[t]);
    expect(all[field]).toBe(kind);
  });

  it('gives a field shared by several types the same kind everywhere', () => {
    const seen = new Map<string, string>(Object.entries(COMMON_COMPONENT_FIELDS));
    for (const t of PROMOTION_TYPES) {
      for (const [f, k] of Object.entries(TYPE_FIELDS[t])) {
        expect(seen.get(f) ?? k, `${t}.${f}`).toBe(k);
        seen.set(f, k);
      }
    }
  });
});

describe('componentSchema', () => {
  it.each(PROMOTION_TYPES)('%s round-trips with every field set', (type) => {
    const c = sampleComponent(type);
    expect(componentSchema.parse(c)).toEqual(c);
  });

  it.each(PROMOTION_TYPES)('%s round-trips with only type and vertical', (type) => {
    const c = { type, vertical: allowedVertical(type) };
    expect(componentSchema.parse(c)).toEqual(c);
  });

  it.each(PROMOTION_TYPES)('%s rejects a wrong-typed field', (type) => {
    const fields = { ...COMMON_COMPONENT_FIELDS, ...TYPE_FIELDS[type] };
    for (const [field, kind] of Object.entries(fields)) {
      const wrong = kind === 'text' || kind === 'text_list' ? 42 : '42';
      expect(accepts({ ...sampleComponent(type), [field]: wrong }), `${type}.${field}`).toBe(false);
    }
  });

  it.each(PROMOTION_TYPES)('%s rejects null filler on every field', (type) => {
    const fields = { ...COMMON_COMPONENT_FIELDS, ...TYPE_FIELDS[type] };
    for (const field of Object.keys(fields)) {
      expect(accepts({ type, vertical: allowedVertical(type), [field]: null }), field).toBe(false);
    }
  });

  it('rejects a key that is present with the value undefined', () => {
    expect(accepts({ type: 'cashback', vertical: 'sports', max_amount: undefined })).toBe(false);
    expect(accepts({ type: 'cashback', vertical: 'sports', wagering_requirement: undefined })).toBe(
      false,
    );
  });

  it('accepts min_stake and max_stake on every type, as money', () => {
    for (const type of ['cashback', 'free_spins', 'acca_insurance', 'bingo_room_promo'] as const) {
      const c = { type, vertical: allowedVertical(type), min_stake: 5, max_stake: 15 };
      expect(componentSchema.parse(c), type).toEqual(c);
      expect(accepts({ ...c, min_stake: '$5' }), type).toBe(false);
      expect(accepts({ ...c, max_stake: -1 }), type).toBe(false);
    }
  });

  it('rejects an unknown field instead of dropping it', () => {
    expect(accepts({ type: 'cashback', vertical: 'sports', bogus: 1 })).toBe(false);
  });

  it('rejects a field that belongs to another type', () => {
    expect(accepts({ type: 'cashback', vertical: 'sports', min_legs: 4 })).toBe(false);
  });

  it('rejects an unknown type and a missing vertical', () => {
    expect(accepts({ type: 'mega_bonus', vertical: 'sports' })).toBe(false);
    expect(accepts({ type: 'cashback' })).toBe(false);
  });
});

describe('type and vertical (Q2)', () => {
  it('lets a cross-vertical type use every vertical, including multi', () => {
    for (const v of VERTICALS) expect(accepts({ type: 'cashback', vertical: v }), v).toBe(true);
  });

  it('lets a sports type use sports or virtuals only', () => {
    expect(accepts({ type: 'acca_boost', vertical: 'sports' })).toBe(true);
    expect(accepts({ type: 'acca_boost', vertical: 'virtuals' })).toBe(true);
    for (const v of ['casino', 'live_casino', 'poker', 'bingo', 'multi']) {
      expect(accepts({ type: 'acca_boost', vertical: v }), v).toBe(false);
    }
  });

  it.each([
    ['free_spins', 'casino'],
    ['game_show_promo', 'live_casino'],
    ['rakeback', 'poker'],
    ['bingo_room_promo', 'bingo'],
  ] as const)('restricts %s to %s', (type, only) => {
    for (const v of VERTICALS) expect(accepts({ type, vertical: v }), v).toBe(v === only);
  });
});

describe('other (D3)', () => {
  it('accepts other with its wording in any vertical', () => {
    for (const v of VERTICALS) {
      expect(accepts({ type: 'other', vertical: v, unclassified_wording: 'Spin the wheel' })).toBe(
        true,
      );
    }
  });

  it('rejects other without wording or with empty wording', () => {
    expect(accepts({ type: 'other', vertical: 'casino' })).toBe(false);
    expect(accepts({ type: 'other', vertical: 'casino', unclassified_wording: '' })).toBe(false);
  });

  it('rejects other with any extra field', () => {
    expect(
      accepts({ type: 'other', vertical: 'casino', unclassified_wording: 'x', max_win: 10 }),
    ).toBe(false);
  });
});
