import { COMPONENT_FIELD_NAMES, LOGIC_QUESTION_NAMES, ROW_NAMES } from '@betpromo/domain';
import { PROMOTION_FIELDS } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import { FIELD_LABEL, fieldLabel, pillText, sideText, valueText, verticalLabel } from './format.ts';

describe('fieldLabel', () => {
  it('uses a human name for each field (owner, 2026-11-16)', () => {
    expect(fieldLabel('wagering_requirement')).toBe('Wagering requirement');
    expect(fieldLabel('ends_on')).toBe('End date');
    expect(fieldLabel('starts_on')).toBe('Start date');
    expect(fieldLabel('max_bonus')).toBe('Maximum bonus');
    expect(fieldLabel('min_odds')).toBe('Minimum odds');
    expect(fieldLabel('cashback_percent')).toBe('Cashback');
    expect(fieldLabel('logic.attaches_to')).toBe('Qualifying activity');
    expect(fieldLabel('logic.earned_when')).toBe('Earning condition');
    expect(fieldLabel('logic.effect')).toBe('Benefit');
    expect(fieldLabel('logic.reward_form')).toBe('Reward form');
  });

  it('names only real fields (a typo would silently never apply)', () => {
    const known = new Set<string>([
      ...COMPONENT_FIELD_NAMES,
      ...PROMOTION_FIELDS,
      ...LOGIC_QUESTION_NAMES.map((q) => `logic.${q}`),
      'levels',
    ]);
    for (const field of Object.keys(FIELD_LABEL)) expect(known).toContain(field);
  });

  it('falls back to words for a field with no human name yet', () => {
    expect(fieldLabel('scoring_mechanic')).toBe('Scoring mechanic');
  });
});

describe('verticalLabel and pillText', () => {
  it('names every vertical', () => {
    expect(verticalLabel('sports')).toBe('Sports');
    expect(verticalLabel('live_casino')).toBe('Live casino');
    expect(verticalLabel('multi')).toBe('Multi-product');
    expect(verticalLabel('virtuals')).toBe('Virtuals');
  });

  it('a pill carries the vertical label and the row name (D4)', () => {
    expect(pillText({ vertical: 'casino', row: 'deposit_offer' })).toBe(
      `Casino · ${ROW_NAMES.deposit_offer}`,
    );
  });
});

describe('valueText', () => {
  it('formats each kind', () => {
    expect(valueText('wagering_requirement', 35)).toBe('35x');
    expect(valueText('cashback_percent', 40)).toBe('40%');
    expect(valueText('max_bonus', 1000, 'AMD')).toBe('1,000 AMD');
    expect(valueText('max_bonus', 1000)).toBe('1,000');
    expect(valueText('max_bonus', 1234567.5, 'EUR')).toBe('1,234,567.5 EUR');
    expect(valueText('min_odds', 1.5)).toBe('1.50');
    expect(valueText('spins_count', 7)).toBe('7');
    expect(valueText('new_customers_only', true)).toBe('Yes');
    expect(valueText('new_customers_only', false)).toBe('No');
    expect(valueText('ends_on', '2026-12-31')).toBe('31 Dec 2026');
    expect(valueText('recurrence', 'one_time')).toBe('one time');
    expect(valueText('basis', 'net_loss')).toBe('net loss');
    expect(valueText('logic.earned_when', 'bet_loses')).toBe('bet loses');
    expect(valueText('conditions', 'Opt in first.')).toBe('Opt in first.');
    expect(valueText('eligible_games', ['Slots', 'Crash games'])).toBe('Slots, Crash games');
  });

  it('formats a money range', () => {
    expect(valueText('reward_range', { min: 1, max: 100 }, 'AMD')).toBe('1 – 100 AMD');
    expect(valueText('reward_range', { max: 450000 }, 'AMD')).toBe('up to 450,000 AMD');
    expect(valueText('reward_range', { min: 5 }, 'AMD')).toBe('from 5 AMD');
  });

  it('writes a number of days with its unit (third user test, 2026-12-02)', () => {
    expect(valueText('expiry_days', 7)).toBe('7 days');
    expect(valueText('refund_expiry_days', 1)).toBe('1 day');
    expect(valueText('duration_days', 30)).toBe('30 days');
    expect(valueText('spins_count', 7)).toBe('7');
  });

  it('turns structured values into readable text, never [object Object] (Review Focus 4)', () => {
    // Human words, not machine keys (owner, 2026-11-16).
    expect(
      valueText(
        'levels',
        [
          { condition: '3-4', boost_percent: 10, reward_range: { min: 1, max: 5 } },
          { condition: '5+', boost_percent: 20 },
        ],
        'AMD',
      ),
    ).toBe('3-4: boost 10%, reward range 1 – 5 AMD; 5+: boost 20%');
    expect(
      valueText('boost_ladder', [
        { legs: 4, boost_percent: 5 },
        { legs: 5, boost_percent: 10 },
      ]),
    ).toBe('4 legs: 5%; 5 legs: 10%');
    expect(
      valueText(
        'deposits_covered',
        [{ deposit_number: 1, match_percent: 100, max_bonus: 100 }, { deposit_number: 2 }],
        'AMD',
      ),
    ).toBe('deposit 1: deposit match 100%, maximum bonus 100 AMD; deposit 2');
    expect(valueText('game_contribution', { slots: 100, table_games: 10 })).toBe(
      'slots 100%, table_games 10%',
    );
    const texts = [
      valueText('levels', [
        { condition: 'Gold', tiers: ['A', 'B'], deposits_covered: [{ deposit_number: 1 }] },
      ]),
    ];
    for (const text of texts) {
      expect(text).not.toContain('[object Object]');
      expect(text).not.toMatch(/[a-z]+_[a-z]+:/);
    }
  });
});

describe('valueText: odds are never rounded (owner, 2026-11-16)', () => {
  it('pads to two decimals but keeps every stated digit', () => {
    expect(valueText('min_odds', 1.5)).toBe('1.50');
    expect(valueText('min_odds', 2)).toBe('2.00');
    expect(valueText('min_odds', 1.505)).toBe('1.505');
    expect(valueText('min_odds', 1.504)).toBe('1.504');
  });
});

describe('sideText (D8: em-dash, never zero)', () => {
  const line = { kind: 'field', field: 'ends_on' } as const;

  it('a side not stated before is a dash with a caption', () => {
    expect(sideText({ ...line, to: '2026-12-31' }, 'from')).toEqual({
      text: '—',
      caption: 'not stated before',
    });
  });

  it('a side no longer stated is a dash with a caption', () => {
    expect(sideText({ ...line, from: '2026-12-31' }, 'to')).toEqual({
      text: '—',
      caption: 'no longer stated',
    });
  });

  it('a stated side is its value text', () => {
    expect(sideText({ ...line, from: '2026-12-31', to: '2027-01-07' }, 'to')).toEqual({
      text: '7 Jan 2027',
    });
  });

  it('a stated zero stays a zero: it is a value, not a missing one', () => {
    expect(
      sideText({ kind: 'field', field: 'wagering_requirement', from: 0, to: 5 }, 'from'),
    ).toEqual({
      text: '0x',
    });
  });
});

// Review minor M2: a missing side is found by its value, not by its key; yes/no is strict.
describe('missing values are never printed as text', () => {
  it('an explicit undefined side is a dash with its caption, not "undefined"', () => {
    const line = { kind: 'field', field: 'ends_on', from: undefined, to: undefined } as const;
    expect(sideText(line, 'from')).toEqual({ text: '—', caption: 'not stated before' });
    expect(sideText(line, 'to')).toEqual({ text: '—', caption: 'no longer stated' });
  });

  it('only a real false is "No"', () => {
    expect(valueText('new_customers_only', false)).toBe('No');
    expect(valueText('new_customers_only', 'unknown')).toBe('unknown');
  });
});
