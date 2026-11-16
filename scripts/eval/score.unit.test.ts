import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { stubParser } from '@betpromo/parser';
import { describe, expect, it } from 'vitest';
import { formatScorecard } from './report.ts';
import { formatListScorecard } from './report.ts';
import { combine, score, scoreList, scoreParserOutput } from './score.ts';

const ans = (value: string, evidence: string) => ({ value, evidence });

const PAGE =
  'Welcome Package: deposit and get 100% up to £100 in bonus + 50 spins on Book of Dead, Starburst. ' +
  'Weekly Leaderboard: top 20 win. Monthly Leaderboard: top 10 win. Daily wheel: 2 free tries.';

const welcomePackage = parsePromotion({
  name: 'Welcome Package',
  raw_text:
    'Welcome Package: deposit and get 100% up to £100 in bonus + 50 spins on Book of Dead, Starburst.',
  min_deposit: 20,
  currency: 'GBP',
  components: [
    {
      vertical: 'multi',
      logic: {
        attaches_to: ans('deposit', 'deposit'),
        effect: ans('deposit_match', '100% up to £100'),
        reward_form: ans('bonus', 'in bonus'),
      },
      match_percent: 100,
      max_bonus: 100,
    },
    {
      vertical: 'casino',
      logic: {
        attaches_to: ans('deposit', 'deposit'),
        effect: ans('reward', '50 spins'),
        reward_form: ans('free_spins', '50 spins'),
      },
      spins_count: 50,
      eligible_games: ['Book of Dead', 'Starburst'],
    },
  ],
});

const league = parsePromotion({
  name: 'Big League',
  raw_text:
    'Weekly Leaderboard: top 20 win. Monthly Leaderboard: top 10 win. Daily wheel: 2 free tries.',
  components: [
    { vertical: 'casino', logic: { earned_when: ans('rank', 'Leaderboard') }, places_paid: 20 },
    { vertical: 'casino', logic: { earned_when: ans('rank', 'Leaderboard') }, places_paid: 10 },
    {
      vertical: 'casino',
      logic: { earned_when: ans('random_pick', 'wheel') },
      recurrence: 'daily',
    },
  ],
});

const withComponents = (p: ParsedPromotion, components: readonly unknown[]): ParsedPromotion => {
  const { verticals: _derived, ...input } = p;
  void _derived;
  return parsePromotion({ ...input, components });
};

describe('score: promotions', () => {
  it('scores an empty parser as 0% with every promotion missing', () => {
    const s = score([welcomePackage], [], 'f', PAGE);
    expect(s.promotionsMissing).toBe(1);
    expect(s.fieldsCorrect).toBe(0);
    expect(s.rowsCorrect).toBe(0);
    expect(s.componentsExpected).toBe(2);
  });

  it('scores a perfect parser as 100%', () => {
    const s = score([welcomePackage, league], [welcomePackage, league], 'f', PAGE);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
    expect(s.rowsCorrect).toBe(5);
    expect(s.answersCorrect).toEqual(s.answersExpected);
    expect(s.invented).toEqual([]);
  });

  it('counts extra promotions and lists their fields and answers as invented', () => {
    const s = score([league], [league, welcomePackage], 'f', PAGE);
    expect(s.promotionsExtra).toBe(1);
    expect(s.invented).toContain('f/Welcome Package/min_deposit');
    expect(s.invented).toContain('f/Welcome Package/components[0].logic.effect');
  });

  it('keeps D11: one expected and one returned promotion match by position, name scored', () => {
    const renamed = { ...welcomePackage, name: 'Welcome Offer' };
    const s = score([welcomePackage], [renamed], 'f', PAGE);
    expect(s.promotionsMatched).toBe(1);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected - 1);
  });
});

describe('score: components by row', () => {
  it('matches components by row, not position', () => {
    const moved = withComponents(league, [
      league.components[2],
      league.components[0],
      league.components[1],
    ]);
    const s = score([league], [moved], 'f', PAGE);
    expect(s.rowsCorrect).toBe(3);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
  });

  it('pairs same-row components by content, not by order', () => {
    const swapped = withComponents(league, [
      league.components[1],
      league.components[0],
      league.components[2],
    ]);
    const s = score([league], [swapped], 'f', PAGE);
    expect(s.rowsCorrect).toBe(3);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
    expect(s.invented).toEqual([]);
  });

  it('pairs same-row components in order when their content does not decide', () => {
    const rank = { earned_when: ans('rank', 'Leaderboard') };
    const expected = withComponents(league, [
      { vertical: 'casino', logic: rank, places_paid: 20 },
      { vertical: 'casino', logic: rank, places_paid: 10 },
    ]);
    const actual = withComponents(league, [
      { vertical: 'sports', logic: rank, min_stake: 1 },
      { vertical: 'sports', logic: rank, min_stake: 2 },
    ]);
    const s = score([expected], [actual], 'f', PAGE);
    expect(s.rowsCorrect).toBe(2);
    expect(s.invented).toEqual([
      'f/Big League/components[0].min_stake',
      'f/Big League/components[1].min_stake',
    ]);
  });

  it('gives each component its best partner over the whole promotion, not first come', () => {
    const rank = { earned_when: ans('rank', 'Leaderboard') };
    const weekly = { vertical: 'casino', logic: rank, places_paid: 20, recurrence: 'weekly' };
    const plain = { vertical: 'casino', logic: rank, places_paid: 20 };
    const expected = withComponents(league, [plain, weekly]);
    const actual = withComponents(league, [weekly, plain]);
    const s = score([expected], [actual], 'f', PAGE);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
    expect(s.invented).toEqual([]);
  });

  it('a component with the wrong row is unmatched', () => {
    const wrong = withComponents(league, [
      league.components[0],
      league.components[1],
      { vertical: 'casino', logic: { earned_when: ans('draw', 'wheel') }, recurrence: 'daily' },
    ]);
    const s = score([league], [wrong], 'f', PAGE);
    expect(s.rowsCorrect).toBe(2);
    expect(s.invented).toContain('f/Big League/components[2].recurrence');
    expect(s.invented).toContain('f/Big League/components[2].logic.earned_when');
    expect(s.confusion.get('instant_random_reward')?.get('prize_draw')).toBe(1);
  });

  it('splits row accuracy into classified and unclassified components (reported, not gated)', () => {
    const titleOnly = parsePromotion({
      name: 'Mystery',
      raw_text: 'Mystery',
      components: [{ vertical: 'casino', logic: {} }],
    });
    const silent = withComponents(
      league,
      league.components.map((c) => ({ ...c, logic: {} })),
    );
    const s = score([league, titleOnly], [silent, titleOnly], 'f', PAGE);
    expect(s.rowsCorrect).toBe(1);
    expect([s.classifiedCorrect, s.classifiedExpected]).toEqual([0, 3]);
    expect([s.unclassifiedCorrect, s.unclassifiedExpected]).toEqual([1, 1]);
  });

  it('records a missing component as row -> (missing)', () => {
    const fewer = withComponents(league, [league.components[0], league.components[1]]);
    const s = score([league], [fewer], 'f', PAGE);
    expect(s.confusion.get('instant_random_reward')?.get('(missing)')).toBe(1);
  });
});

describe('score: answers and evidence', () => {
  it('scores each question separately', () => {
    const cash = withComponents(welcomePackage, [
      {
        ...welcomePackage.components[0],
        logic: {
          ...welcomePackage.components[0]?.logic,
          reward_form: ans('cash', 'in bonus'),
        },
      },
      welcomePackage.components[1],
    ]);
    const s = score([welcomePackage], [cash], 'f', PAGE);
    expect(s.answersCorrect.reward_form).toBe(s.answersExpected.reward_form - 1);
    expect(s.answersCorrect.effect).toBe(s.answersExpected.effect);
  });

  it('counts a text field copied verbatim from the expected promotion text as correct', () => {
    const rank = { earned_when: ans('rank', 'Leaderboard') };
    const expected = withComponents(league, [
      { vertical: 'casino', logic: rank, scoring_mechanic: 'Weekly Leaderboard: top 20 win.' },
    ]);
    const quoted = withComponents(league, [
      { vertical: 'casino', logic: rank, scoring_mechanic: 'top  20 win' },
    ]);
    const made = withComponents(league, [
      { vertical: 'casino', logic: rank, scoring_mechanic: 'top 50 win' },
    ]);
    const ok = score([expected], [quoted], 'f', PAGE);
    expect(ok.fieldsCorrect).toBe(ok.fieldsExpected);
    const wrong = score([expected], [made], 'f', PAGE);
    expect(wrong.fieldsCorrect).toBe(wrong.fieldsExpected - 1);
  });

  it('still compares fields of other kinds exactly', () => {
    const rank = { earned_when: ans('rank', 'Leaderboard') };
    const expected = withComponents(league, [{ vertical: 'casino', logic: rank, places_paid: 20 }]);
    const other = withComponents(league, [{ vertical: 'casino', logic: rank, places_paid: 10 }]);
    const s = score([expected], [other], 'f', PAGE);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected - 1);
  });

  it('gives a table field (levels) partial credit, cell by cell, rows found by condition', () => {
    const back = { earned_when: ans('rank', 'Leaderboard') };
    const level = (condition: string, cashback_percent: number) => ({
      condition,
      cashback_percent,
    });
    const expected = withComponents(league, [
      {
        vertical: 'casino',
        logic: back,
        levels: [level('Bronze', 2), level('Silver', 3), level('Gold', 5)],
      },
    ]);
    const actual = withComponents(league, [
      {
        vertical: 'casino',
        logic: back,
        levels: [level('Gold', 5), level('Bronze', 2), level('Silver', 4)],
      },
    ]);
    const s = score([expected], [actual], 'f', PAGE);
    // name and vertical are right; levels: Bronze 2/2 cells, Silver 1/2, Gold 2/2.
    expect(s.fieldsExpected).toBe(3);
    expect(s.fieldsCorrect).toBeCloseTo(2 + (1 + 0.5 + 1) / 3);
  });

  it('gives a table that leaves out one column the share of its cells that match', () => {
    const back = { earned_when: ans('rank', 'Leaderboard') };
    const row = (condition: string, cashback_percent: number, qualifying_condition: string) => ({
      condition,
      cashback_percent,
      qualifying_condition,
    });
    const expected = withComponents(league, [
      {
        vertical: 'casino',
        logic: back,
        levels: [row('Bronze', 2, 'min 500'), row('Gold', 5, 'min 1000')],
      },
    ]);
    const actual = withComponents(league, [
      {
        vertical: 'casino',
        logic: back,
        levels: [
          { condition: 'Bronze', cashback_percent: 2 },
          { condition: 'Gold', cashback_percent: 5 },
        ],
      },
    ]);
    const s = score([expected], [actual], 'f', PAGE);
    // name and vertical are right; every level has 2 of its 3 cells.
    expect(s.fieldsExpected).toBe(3);
    expect(s.fieldsCorrect).toBeCloseTo(2 + 2 / 3);
  });

  it('gives a table field no credit when the other answer has no table', () => {
    const back = { earned_when: ans('rank', 'Leaderboard') };
    const expected = withComponents(league, [
      {
        vertical: 'casino',
        logic: back,
        levels: [
          { condition: 'Bronze', cashback_percent: 2 },
          { condition: 'Gold', cashback_percent: 5 },
        ],
      },
    ]);
    const actual = withComponents(league, [{ vertical: 'casino', logic: back }]);
    const s = score([expected], [actual], 'f', PAGE);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected - 1);
  });

  it('an answer the parser states that the ground truth leaves absent is invented', () => {
    const extra = withComponents(league, [
      {
        ...league.components[0],
        logic: { earned_when: ans('rank', 'Leaderboard'), reward_form: ans('cash', 'win') },
      },
      league.components[1],
      league.components[2],
    ]);
    expect(score([league], [extra], 'f', PAGE).invented).toContain(
      'f/Big League/components[0].logic.reward_form',
    );
  });

  it('counts evidence found on the page', () => {
    const s = score([league], [league], 'f', PAGE);
    expect(s.evidenceTotal).toBe(3);
    expect(s.evidenceTraced).toBe(3);
    expect(score([league], [league], 'f', 'another page').evidenceTraced).toBe(0);
  });

  it('compares eligible_games as a set', () => {
    const games = withComponents(welcomePackage, [
      welcomePackage.components[0],
      { ...welcomePackage.components[1], eligible_games: ['Starburst', 'Book of Dead'] },
    ]);
    const s = score([welcomePackage], [games], 'f', PAGE);
    expect(s.fieldsCorrect).toBe(s.fieldsExpected);
  });
});

describe('scoreParserOutput', () => {
  it('records output that fails the domain schema as invalid, not scored', () => {
    const s = scoreParserOutput([league], [{ name: 'x', components: [] }], 'f', PAGE);
    expect(s.outputsInvalid).toHaveLength(1);
    expect(s.promotionsMissing).toBe(1);
  });

  it('does not crash when the parser returns something that is not a list', () => {
    const s = scoreParserOutput([league], 'nope', 'f', PAGE);
    expect(s.outputsInvalid[0]).toContain('parser did not return a list');
  });

  it('ignores a stated verticals list and re-derives it', () => {
    const s = scoreParserOutput([league], [{ ...league, verticals: ['sports'] }], 'f', PAGE);
    expect(s.outputsInvalid).toEqual([]);
    expect(s.rowsCorrect).toBe(3);
  });
});

describe('combine', () => {
  it('adds counts, per-question counts and confusion', () => {
    const a = score([league], [league], 'a', PAGE);
    const b = score([welcomePackage], [], 'b', PAGE);
    const t = combine([a, b]);
    expect(t.rowsCorrect).toBe(3);
    expect(t.componentsExpected).toBe(5);
    expect(t.answersExpected.effect).toBe(a.answersExpected.effect + b.answersExpected.effect);
    expect(t.confusion.get('deposit_offer')?.get('(missing)')).toBe(2);
  });
});

describe('formatScorecard', () => {
  it('prints row accuracy, per-question accuracy, evidence and the row confusion', () => {
    const s = score([welcomePackage], [], 'vbet.am-2026-11-13', PAGE);
    const text = formatScorecard(
      [['vbet.am-2026-11-13', s]],
      [{ id: 'bad.com-2026-11-13', reason: 'missing expected.json' }],
    );
    expect(text).toMatch(/row accuracy\s+0\/2\s+0\.0%/);
    expect(text).toMatch(
      /rows \(reported, not gated\)\n\s+classified\s+0\/2\s+0\.0%\n\s+unclassified\s+0\/0\s+—/,
    );
    expect(text).toMatch(/attaches_to\s+0\/2/);
    expect(text).toMatch(/evidence\s+0\/0\s+—/);
    expect(text).toMatch(/deposit_offer\s+->\s+\(missing\)\s+2/);
    expect(text).toContain('bad.com-2026-11-13: missing expected.json');
  });

  it('shows an em-dash, never 0%, when there is nothing to measure', () => {
    const text = formatScorecard([], []);
    expect(text).toMatch(/field accuracy\s+0\/0\s+—/);
    expect(text).not.toContain('0.0%');
  });
});

describe('scoreList (list pages only find promotions)', () => {
  it('matches names case- and space-insensitively, counting repeated cards', () => {
    const s = scoreList(
      [{ name: 'Acca Boost' }, { name: 'Free Bet' }, { name: 'Free Bet' }],
      [{ name: 'acca  boost' }, { name: 'Free Bet' }, { name: 'Made Up' }],
      'f',
    );
    expect(s).toMatchObject({ expected: 3, found: 2, extra: 1 });
    expect(s.missing).toEqual(['f/Free Bet']);
    expect(s.extraNames).toEqual(['f/Made Up']);
  });

  it('records output that is not a named promotion as invalid', () => {
    const s = scoreList([{ name: 'A' }], [{ name: 'A' }, { title: 'B' }, 'C'], 'f');
    expect(s.found).toBe(1);
    expect(s.invalid).toHaveLength(2);
  });

  it('is printed as reported, not gated', () => {
    const s = scoreList([{ name: 'A' }, { name: 'B' }], [{ name: 'A' }], 'f');
    const text = formatListScorecard([['f', s]]);
    expect(text).toMatch(/reported, not gated/);
    expect(text).toMatch(/found\s+1\/2\s+50\.0%/);
  });
});

describe('stubParser', () => {
  it('returns no promotions', async () => {
    expect(await stubParser({ html: '<p>10% cashback</p>', url: 'https://x.com' })).toEqual([]);
  });
});
