import { describe, expect, it } from 'vitest';
import type { FieldKind } from './field-kinds.ts';
import { FIELD_KINDS, SAMPLE, fieldSchema } from './field-kinds.ts';

const ok = (kind: FieldKind, value: unknown): boolean => fieldSchema(kind).safeParse(value).success;

describe('every field kind', () => {
  it.each(FIELD_KINDS)('%s accepts its sample value', (kind) => {
    expect(ok(kind, SAMPLE[kind])).toBe(true);
  });

  it.each(FIELD_KINDS)('%s rejects null', (kind) => {
    expect(ok(kind, null)).toBe(false);
  });

  it.each(FIELD_KINDS)('%s rejects undefined as a value', (kind) => {
    expect(ok(kind, undefined)).toBe(false);
  });

  it('returns the value unchanged (no coercion, no defaults)', () => {
    for (const kind of FIELD_KINDS) {
      expect(fieldSchema(kind).parse(SAMPLE[kind]), kind).toEqual(SAMPLE[kind]);
    }
  });
});

describe('numbers', () => {
  it.each(['35', '£100', '35x', '100%'])('money, percent and multiplier reject text %j', (v) => {
    expect(ok('money', v)).toBe(false);
    expect(ok('percent', v)).toBe(false);
    expect(ok('multiplier', v)).toBe(false);
    expect(ok('odds', v)).toBe(false);
    expect(ok('count', v)).toBe(false);
  });

  it('rejects out-of-range numbers', () => {
    expect(ok('money', -1)).toBe(false);
    expect(ok('percent', -5)).toBe(false);
    expect(ok('multiplier', -1)).toBe(false);
    expect(ok('odds', 1)).toBe(false);
    expect(ok('odds', 0.5)).toBe(false);
    expect(ok('count', 2.5)).toBe(false);
    expect(ok('count', -1)).toBe(false);
  });

  it('rejects NaN and Infinity', () => {
    for (const kind of ['money', 'percent', 'multiplier', 'odds', 'count'] as const) {
      expect(ok(kind, Number.NaN), kind).toBe(false);
      expect(ok(kind, Number.POSITIVE_INFINITY), kind).toBe(false);
    }
  });

  it('accepts real values at the edges', () => {
    expect(ok('money', 0)).toBe(true);
    expect(ok('percent', 200)).toBe(true); // a 200% match is real
    expect(ok('multiplier', 0)).toBe(true); // a stated "0x" is real data
    expect(ok('odds', 1.01)).toBe(true);
    expect(ok('count', 0)).toBe(true);
  });
});

describe('boolean', () => {
  it.each(['true', 'false', 0, 1])('rejects %j', (v) => {
    expect(ok('boolean', v)).toBe(false);
  });

  it('accepts false', () => {
    expect(ok('boolean', false)).toBe(true);
  });
});

describe('text and filler', () => {
  it('rejects empty and whitespace-only text', () => {
    expect(ok('text', '')).toBe(false);
    expect(ok('text', '   ')).toBe(false);
  });

  it('rejects text with untrimmed edges rather than silently trimming', () => {
    expect(ok('text', ' monday')).toBe(false);
  });

  it('rejects filler collections', () => {
    expect(ok('text_list', [])).toBe(false);
    expect(ok('contribution_map', {})).toBe(false);
    expect(ok('money_range', {})).toBe(false);
    expect(ok('deposit_tiers', [])).toBe(false);
    expect(ok('boost_ladder', [])).toBe(false);
  });

  it('rejects a text list with duplicates or empty items', () => {
    expect(ok('text_list', ['slots', 'slots'])).toBe(false);
    expect(ok('text_list', ['slots', ''])).toBe(false);
  });
});

describe('formats', () => {
  it.each(['gbp', '£', 'GB', 'POUND'])('currency rejects %j', (v) => {
    expect(ok('currency', v)).toBe(false);
  });

  it.each(['/terms', 'terms.html', 'ftp://x.com/t', 'javascript:alert(1)'])(
    'url rejects %j',
    (v) => {
      expect(ok('url', v)).toBe(false);
    },
  );

  it.each(['13/11/2026', '2026-11-13T00:00:00Z', '2026-13-01', '2026-02-30'])(
    'date rejects %j',
    (v) => {
      expect(ok('date', v)).toBe(false);
    },
  );
});

describe('enums', () => {
  it.each([
    ['recurrence', ['daily', 'weekly', 'monthly', 'one_time'], 'yearly'],
    ['payout_form', ['cash', 'bonus', 'free_bet', 'free_spins', 'physical'], 'points'],
    ['wagering_applies_to', ['bonus', 'deposit_and_bonus', 'winnings', 'none'], 'deposit'],
    ['cashback_basis', ['net_loss', 'deposit', 'stake'], 'turnover'],
  ] as const)('%s accepts exactly its values', (kind, values, bad) => {
    for (const v of values) expect(ok(kind, v), v).toBe(true);
    expect(ok(kind, bad)).toBe(false);
  });
});

describe('structured kinds', () => {
  it('contribution_map rejects a value above 100 or as text', () => {
    expect(ok('contribution_map', { slots: 101 })).toBe(false);
    expect(ok('contribution_map', { slots: '100%' })).toBe(false);
  });

  it('money_range needs at least one bound and min <= max', () => {
    expect(ok('money_range', { min: 5 })).toBe(true);
    expect(ok('money_range', { max: 500 })).toBe(true);
    expect(ok('money_range', { min: 10, max: 5 })).toBe(false);
    expect(ok('money_range', { min: 5, extra: 1 })).toBe(false);
  });

  it('rejects inner keys present with the value undefined', () => {
    expect(ok('money_range', { min: 5, max: undefined })).toBe(false);
    expect(ok('deposit_tiers', [{ deposit_number: 1, match_percent: undefined }])).toBe(false);
  });

  it('deposit_tiers rejects unknown keys and deposit_number 0', () => {
    expect(ok('deposit_tiers', [{ deposit_number: 1, match_percent: 100, bogus: 1 }])).toBe(false);
    expect(ok('deposit_tiers', [{ deposit_number: 0, match_percent: 100 }])).toBe(false);
  });

  it('boost_ladder needs legs and boost_percent on each step', () => {
    expect(ok('boost_ladder', [{ legs: 4 }])).toBe(false);
    expect(ok('boost_ladder', [{ legs: 0, boost_percent: 5 }])).toBe(false);
    expect(ok('boost_ladder', [{ legs: 4, boost_percent: 5 }])).toBe(true);
  });
});
