import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { stubParser } from '@betpromo/parser';
import { describe, expect, it } from 'vitest';
import { formatScorecard } from './report.ts';
import { combine, score, scoreParserOutput } from './score.ts';

const welcomePackage = parsePromotion({
  name: 'Welcome Package',
  raw_text: 'Welcome Package: 100% up to £100 + 50 spins + £10 free bet',
  min_deposit: 20,
  currency: 'GBP',
  components: [
    {
      type: 'welcome_bonus',
      vertical: 'multi',
      match_percent: 100,
      max_bonus: 100,
      wagering_requirement: 35,
    },
    {
      type: 'free_spins',
      vertical: 'casino',
      spins_count: 50,
      eligible_games: ['Book of Dead', 'Starburst'],
    },
  ],
});

const cashback = parsePromotion({
  name: 'Weekly Cashback',
  raw_text: '10% cashback every Monday',
  components: [{ type: 'cashback', vertical: 'sports', cashback_percent: 10 }],
});

/**
 * On a page with one expected and one returned promotion, the name is scored as one field
 * (owner decision D11, 2026-11-14).
 */
const NAME = 1;

/** Fields in welcomePackage, excluding name, raw_text, type and verticals. */
const WELCOME_FIELDS = 2 /* promotion */ + 4 /* welcome_bonus */ + 3; /* free_spins */

function withComponents(p: ParsedPromotion, components: unknown[]): ParsedPromotion {
  const { verticals: _derived, ...input } = p;
  void _derived;
  return parsePromotion({ ...input, components });
}

describe('score', () => {
  it('scores an empty parser as 0% with every promotion missing', () => {
    const s = score([welcomePackage], [], 'f');
    expect(s.fieldsExpected).toBe(WELCOME_FIELDS);
    expect(s.fieldsCorrect).toBe(0);
    expect(s.componentsExpected).toBe(2);
    expect(s.typesCorrect).toBe(0);
    expect(s.promotionsExpected).toBe(1);
    expect(s.promotionsMatched).toBe(0);
    expect(s.promotionsMissing).toBe(1);
    expect(s.promotionsExtra).toBe(0);
    expect(s.confusion.get('welcome_bonus')?.get('(missing)')).toBe(1);
    expect(s.confusion.get('free_spins')?.get('(missing)')).toBe(1);
    expect(s.invented).toEqual([]);
  });

  it('scores a perfect parser as 100%', () => {
    const s = score([welcomePackage, cashback], [cashback, welcomePackage], 'f');
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
    expect(s.typesCorrect).toBe(s.componentsExpected);
    expect(s.promotionsMatched).toBe(2);
    expect(s.rawTextPresent).toBe(2);
    expect(s.promotionsMissing).toBe(0);
    expect(s.invented).toEqual([]);
    expect(s.confusion.get('cashback')?.get('cashback')).toBe(1);
  });

  it('matches promotions by name, ignoring case and extra spaces', () => {
    const renamed = { ...cashback, name: '  weekly   CASHBACK ' };
    const s = score([cashback], [renamed], 'f');
    expect(s.promotionsMatched).toBe(1);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
  });

  it('records a misclassification in the confusion matrix', () => {
    const actual = withComponents(welcomePackage, [
      { type: 'deposit_match_spins', vertical: 'casino', match_percent: 100, max_bonus: 100 },
      welcomePackage.components[1],
    ]);
    const s = score([welcomePackage], [actual], 'f');
    expect(s.typesCorrect).toBe(1);
    expect(s.confusion.get('welcome_bonus')?.get('deposit_match_spins')).toBe(1);
    expect(s.confusion.get('free_spins')?.get('free_spins')).toBe(1);
  });

  it('counts a wrong value as expected but not correct', () => {
    const actual = { ...welcomePackage, min_deposit: 10 };
    const s = score([welcomePackage], [actual], 'f');
    expect(s.fieldsCorrect).toBe(WELCOME_FIELDS - 1 + NAME);
  });

  it('lists a field the source did not state as invented', () => {
    const actual = withComponents(cashback, [
      { type: 'cashback', vertical: 'sports', cashback_percent: 10, wagering_requirement: 1 },
    ]);
    const s = score([cashback], [actual], 'shop.com-2026-11-13');
    expect(s.invented).toEqual([
      'shop.com-2026-11-13/Weekly Cashback/components[0].wagering_requirement',
    ]);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
  });

  it('lists an invented promotion-level field', () => {
    const actual = { ...cashback, new_customers_only: false };
    expect(score([cashback], [actual], 'f').invented).toEqual([
      'f/Weekly Cashback/new_customers_only',
    ]);
  });

  it('counts missing components as wrong types and their fields as not correct', () => {
    const actual = withComponents(welcomePackage, [welcomePackage.components[0]]);
    const s = score([welcomePackage], [actual], 'f');
    expect(s.typesCorrect).toBe(1);
    expect(s.confusion.get('free_spins')?.get('(missing)')).toBe(1);
    expect(s.fieldsCorrect).toBe(WELCOME_FIELDS - 3 + NAME);
  });

  it('lists every field of an extra component as invented', () => {
    const actual = withComponents(cashback, [
      ...cashback.components,
      { type: 'free_spins', vertical: 'casino', spins_count: 10 },
    ]);
    const s = score([cashback], [actual], 'f');
    expect(s.confusion.get('(extra)')?.get('free_spins')).toBe(1);
    expect(s.invented).toEqual([
      'f/Weekly Cashback/components[1].vertical',
      'f/Weekly Cashback/components[1].spins_count',
    ]);
  });

  it('counts extra and duplicate-name promotions once each', () => {
    const s = score([cashback], [cashback, cashback, welcomePackage], 'f');
    expect(s.promotionsMatched).toBe(1);
    expect(s.promotionsExtra).toBe(2);
    expect(s.promotionsMissing).toBe(0);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
    expect(s.invented).toContain('f/Weekly Cashback/components[0].cashback_percent');
    expect(s.invented).toContain('f/Welcome Package/min_deposit');
  });

  it('matches two expected promotions with the same name to two actual ones', () => {
    const s = score([cashback, cashback], [cashback], 'f');
    expect(s.promotionsMatched).toBe(1);
    expect(s.promotionsMissing).toBe(1);
  });

  it('compares eligible_games as a set', () => {
    const actual = withComponents(welcomePackage, [
      welcomePackage.components[0],
      {
        type: 'free_spins',
        vertical: 'casino',
        spins_count: 50,
        eligible_games: ['Starburst', 'Book of Dead'],
      },
    ]);
    expect(score([welcomePackage], [actual], 'f').fieldsCorrect).toBe(WELCOME_FIELDS + NAME);
  });
});

describe('score: list comparison (review finding 1)', () => {
  it('gives no credit to a list with duplicates that only covers part of the expected set', () => {
    const actual = {
      ...welcomePackage,
      components: [
        welcomePackage.components[0],
        { ...welcomePackage.components[1], eligible_games: ['Book of Dead', 'Book of Dead'] },
      ],
    } as unknown as ParsedPromotion;
    expect(score([welcomePackage], [actual], 'f').fieldsCorrect).toBe(WELCOME_FIELDS - 1 + NAME);
  });
});

describe('scoreParserOutput: unvalidated parser output (review finding 1)', () => {
  it('scores valid output exactly like score()', () => {
    const s = scoreParserOutput([cashback], [cashback], 'f');
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
    expect(s.outputsInvalid).toEqual([]);
  });

  it('does not crash on a promotion without raw_text; records it as invalid', () => {
    const { raw_text: _raw, ...noRaw } = cashback;
    void _raw;
    const s = scoreParserOutput([cashback], [noRaw], 'f');
    expect(s.promotionsMissing).toBe(1);
    expect(s.promotionsMatched).toBe(0);
    expect(s.outputsInvalid).toHaveLength(1);
    expect(s.outputsInvalid[0]).toMatch(/^f\/output\[0\] Weekly Cashback: .*raw_text/s);
  });

  it('records a list with duplicates as invalid output, not as a correct answer', () => {
    const dup = {
      ...cashback,
      country_restrictions: ['GB', 'GB'],
    };
    const s = scoreParserOutput([cashback], [dup], 'f');
    expect(s.outputsInvalid).toHaveLength(1);
    expect(s.promotionsMissing).toBe(1);
  });

  it('accepts a stated verticals list on output, re-deriving it rather than trusting it', () => {
    const wrongVerticals = { ...cashback, verticals: ['bingo'] };
    const s = scoreParserOutput([cashback], [wrongVerticals], 'f');
    expect(s.outputsInvalid).toEqual([]);
    expect(s.promotionsMatched).toBe(1);
  });

  it('does not crash when the parser returns something that is not a list', () => {
    const s = scoreParserOutput([cashback], { promotions: [] }, 'f');
    expect(s.promotionsMissing).toBe(1);
    expect(s.outputsInvalid).toEqual(['f/output: parser did not return a list']);
  });

  it('combines invalid outputs across fixtures', () => {
    const a = scoreParserOutput([cashback], 'nope', 'a');
    const b = scoreParserOutput([cashback], [cashback], 'b');
    expect(combine([a, b]).outputsInvalid).toEqual(['a/output: parser did not return a list']);
  });
});

describe('combine', () => {
  it('adds counts and merges confusion and invented lists', () => {
    const a = score([welcomePackage], [], 'a');
    const b = score([cashback], [{ ...cashback, currency: 'EUR' }], 'b');
    const c = combine([a, b]);
    expect(c.fieldsExpected).toBe(a.fieldsExpected + b.fieldsExpected);
    expect(c.promotionsMissing).toBe(1);
    expect(c.promotionsMatched).toBe(1);
    expect(c.confusion.get('cashback')?.get('cashback')).toBe(1);
    expect(c.confusion.get('welcome_bonus')?.get('(missing)')).toBe(1);
    expect(c.invented).toEqual(['b/Weekly Cashback/currency']);
  });

  it('returns an all-zero score for no fixtures', () => {
    const c = combine([]);
    expect(c.fieldsExpected).toBe(0);
    expect(c.confusion.size).toBe(0);
  });
});

describe('formatScorecard', () => {
  it('prints per-fixture lines, totals, confusion, invented fields and problems', () => {
    const s = score([welcomePackage], [], 'vbet.am-2026-11-13');
    const text = formatScorecard(
      [['vbet.am-2026-11-13', s]],
      [{ id: 'bad.com-2026-11-13', reason: 'missing expected.json' }],
    );
    expect(text).toContain('vbet.am-2026-11-13');
    expect(text).toMatch(/field accuracy\s+0\/9\s+0\.0%/);
    expect(text).toMatch(/welcome_bonus\s+->\s+\(missing\)\s+1/);
    expect(text).toContain('bad.com-2026-11-13: missing expected.json');
  });

  it('lists invalid parser output', () => {
    const s = scoreParserOutput([cashback], 'nope', 'x.com-2026-11-13');
    const text = formatScorecard([['x.com-2026-11-13', s]], []);
    expect(text).toMatch(/invalid parser output\s+1/);
    expect(text).toContain('x.com-2026-11-13/output: parser did not return a list');
  });

  it('shows an em-dash, never 0%, when there is nothing to measure', () => {
    const text = formatScorecard([], []);
    expect(text).toMatch(/field accuracy\s+0\/0\s+—/);
    expect(text).not.toContain('0.0%');
  });
});

describe('stubParser', () => {
  it('returns no promotions', async () => {
    expect(await stubParser({ html: '<p>10% cashback</p>', url: 'https://x.com' })).toEqual([]);
  });
});

describe('score: G2 fields', () => {
  const tiered = parsePromotion({
    name: 'Deposit Spins',
    raw_text: 'Deposit £20 for 20 spins or £50 for 60. Runs 2 Nov 2026 to 30 Jan 2027.',
    starts_on: '2026-11-02',
    ends_on: '2027-01-30',
    components: [
      {
        type: 'free_spins',
        vertical: 'casino',
        duration_days: 5,
        levels: [
          { condition: 'Deposit £20', spins_count: 20 },
          { condition: 'Deposit £50', spins_count: 60 },
        ],
      },
    ],
  });
  /** starts_on, ends_on + vertical, duration_days, levels. */
  const TIERED_FIELDS = 5;

  it('scores starts_on, ends_on, duration_days and levels as fields', () => {
    const s = score([tiered], [tiered], 'f');
    expect(s.fieldsExpected).toBe(TIERED_FIELDS + NAME);
    expect(s.fieldsCorrect).toBe(TIERED_FIELDS + NAME);
  });

  it('counts a missing date as not correct and an extra date as invented', () => {
    const { starts_on: _start, ...rest } = tiered;
    void _start;
    const s = score([tiered], [rest], 'f');
    expect(s.fieldsCorrect).toBe(TIERED_FIELDS - 1 + NAME);
    const { ends_on: _end, ...expected } = tiered;
    void _end;
    expect(score([expected], [tiered], 'f').invented).toEqual(['f/Deposit Spins/ends_on']);
  });

  it('gives no credit for levels when one level value differs', () => {
    const actual = withComponents(tiered, [
      {
        type: 'free_spins',
        vertical: 'casino',
        duration_days: 5,
        levels: [
          { condition: 'Deposit £20', spins_count: 20 },
          { condition: 'Deposit £50', spins_count: 50 },
        ],
      },
    ]);
    expect(score([tiered], [actual], 'f').fieldsCorrect).toBe(TIERED_FIELDS - 1 + NAME);
  });

  it('scores choice_group like any other component field', () => {
    const choice = parsePromotion({
      name: 'Pick one',
      raw_text: 'Bingo bonus or spins',
      components: [
        { type: 'welcome_bonus', vertical: 'bingo', max_bonus: 20, choice_group: 'A' },
        { type: 'free_spins', vertical: 'casino', spins_count: 50, choice_group: 'A' },
      ],
    });
    const unlabelled = withComponents(choice, [
      { type: 'welcome_bonus', vertical: 'bingo', max_bonus: 20 },
      { type: 'free_spins', vertical: 'casino', spins_count: 50 },
    ]);
    const s = score([choice], [unlabelled], 'f');
    // Per component: vertical, the value field, choice_group.
    expect(s.fieldsExpected).toBe(6 + NAME);
    expect(s.fieldsCorrect).toBe(4 + NAME);
  });
});

describe('score: one-promotion pages match by position (owner decision D11, 2026-11-14)', () => {
  const expected = parsePromotion({
    name: 'MAXX',
    raw_text: 'MAXX',
    components: [{ type: 'leaderboard', vertical: 'casino', places_paid: 10 }],
  });
  const renamed = parsePromotion({
    name: 'maxx10',
    raw_text: 'MAXX',
    components: [{ type: 'leaderboard', vertical: 'casino', places_paid: 10 }],
  });

  it('matches the single promotion despite a different name and scores the name as one field', () => {
    const s = score([expected], [renamed], 'f');
    expect(s.promotionsMatched).toBe(1);
    expect(s.promotionsMissing).toBe(0);
    expect(s.promotionsExtra).toBe(0);
    expect(s.invented).toEqual([]);
    // vertical + places_paid + name; the name is the one wrong field.
    expect(s.fieldsExpected).toBe(3);
    expect(s.fieldsCorrect).toBe(2);
  });

  it('gives the name full credit when it matches, ignoring case and spacing', () => {
    const s = score([expected], [{ ...renamed, name: ' maxx ' }], 'f');
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
  });

  it('keeps name matching when either side has more than one promotion', () => {
    const s = score([expected], [renamed, { ...renamed, name: 'Other' }], 'f');
    expect(s.promotionsMatched).toBe(0);
    expect(s.promotionsMissing).toBe(1);
  });
});
