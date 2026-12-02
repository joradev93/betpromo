import type { LogicQuestion, ParsedPromotion, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { compare, summaryLine } from './coverage.ts';
import type { CompetitorParty, CoverageTable, Line, Presence } from './types.ts';

type Answers = Partial<Record<LogicQuestion, string>>;

/** One promotion from logic answers; each answer's evidence is its value word in raw_text. */
function promo(name: string, components: { vertical: Vertical; answers: Answers }[]) {
  const words = components.flatMap((c) => Object.values(c.answers));
  return parsePromotion({
    name,
    raw_text: [name, 'Offer terms.', words.join(' ')].filter((line) => line !== '').join('\n'),
    components: components.map((c) => ({
      vertical: c.vertical,
      logic: Object.fromEntries(
        Object.entries(c.answers).map(([q, value]) => [q, { value, evidence: value }]),
      ),
    })),
  });
}

const deposit = (form?: string): Answers => ({
  attaches_to: 'deposit',
  effect: 'deposit_match',
  ...(form === undefined ? {} : { reward_form: form }),
});

function rival(
  id: string,
  promotions: ParsedPromotion[],
  presence: Partial<Record<Vertical, Presence>> = { casino: 'present', live_casino: 'present' },
): CompetitorParty {
  return { id, label: `${id}.com`, promotions, presence };
}

function fail(): never {
  throw new Error('expected a value');
}

function lineOf(table: CoverageTable, key: string): Line {
  return table.lines.find((l) => l.key === key) ?? fail();
}

describe('compare', () => {
  it('a welcome package covers every form its components pay', () => {
    const welcome = promo('Welcome package', [
      { vertical: 'casino', answers: deposit('bonus') },
      { vertical: 'casino', answers: deposit('free_spins') },
    ]);
    const result = compare({ verticals: ['casino'], own: [welcome], competitors: [] });
    const table = result.tables.at(0) ?? fail();
    expect(table.lines.map((l) => [l.key, l.cells['you']])).toEqual([
      ['deposit_offer:bonus', 'covered'],
      ['deposit_offer:free_spins', 'covered'],
    ]);
  });

  it('a form only a competitor pays is a gap', () => {
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const theirs = promo('Theirs', [{ vertical: 'casino', answers: deposit('free_spins') }]);
    const result = compare({
      verticals: ['casino'],
      own: [own],
      competitors: [rival('a', [theirs])],
    });
    const table = result.tables.at(0) ?? fail();
    expect(result.status).toBe('compared');
    expect(table.gaps).toEqual(['deposit_offer:free_spins']);
    const line = lineOf(table, 'deposit_offer:free_spins');
    expect(line.cells).toEqual({ you: 'not_covered', a: 'covered' });
    expect(line.label).toContain('free spins');
    expect(summaryLine(table)).toBe('1 real gap.');
  });

  it('a competitor without the product is excluded and never makes a gap', () => {
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const theirs = promo('Theirs', [{ vertical: 'casino', answers: deposit('free_spins') }]);
    const result = compare({
      verticals: ['casino'],
      own: [own],
      competitors: [
        rival('a', [theirs], { casino: 'present' }),
        rival('bet365', [], { casino: 'absent' }),
      ],
    });
    const table = result.tables.at(0) ?? fail();
    expect(table.excluded).toEqual([{ id: 'bet365', label: 'bet365.com', presence: 'absent' }]);
    expect(table.lines.every((l) => l.cells['bet365'] === 'absent')).toBe(true);
    expect(summaryLine(table)).toBe('1 real gap. bet365.com excluded, no casino product.');

    const onlyExcluded = compare({
      verticals: ['casino'],
      own: [own],
      competitors: [rival('bet365', [theirs], { casino: 'absent' })],
    });
    expect((onlyExcluded.tables.at(0) ?? fail()).gaps).toEqual([]);
    expect((onlyExcluded.tables.at(0) ?? fail()).lines.map((l) => l.key)).toEqual([
      'deposit_offer:cash',
    ]);
  });

  it('names every exclusion reason', () => {
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const result = compare({
      verticals: ['casino'],
      own: [own],
      competitors: [
        rival('u', [], { casino: 'unknown' }),
        rival('n', [], { casino: 'not_scanned' }),
      ],
    });
    expect(summaryLine(result.tables.at(0) ?? fail())).toBe(
      'No gaps. u.com excluded, casino not confirmed. n.com excluded, not scanned for casino yet.',
    );
  });

  it('builds one table per vertical and keeps components in their own', () => {
    const own = promo('Mixed', [
      { vertical: 'casino', answers: deposit('bonus') },
      { vertical: 'live_casino', answers: deposit('cash') },
    ]);
    const result = compare({
      verticals: ['casino', 'live_casino'],
      own: [own],
      competitors: [],
    });
    expect(result.tables.map((t) => [t.vertical, t.lines.map((l) => l.key)])).toEqual([
      ['casino', ['deposit_offer:bonus']],
      ['live_casino', ['deposit_offer:cash']],
    ]);
  });

  it('a multi component counts in both tables', () => {
    const own = promo('Everywhere', [{ vertical: 'multi', answers: deposit('bonus') }]);
    const result = compare({
      verticals: ['casino', 'live_casino'],
      own: [own],
      competitors: [],
    });
    for (const table of result.tables) {
      expect(table.lines.map((l) => l.key)).toEqual(['deposit_offer:bonus']);
    }
  });

  it('a component with no reward form is not_stated, never a gap, never cash', () => {
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const theirs = promo('Theirs', [{ vertical: 'casino', answers: deposit() }]);
    const table =
      compare({
        verticals: ['casino'],
        own: [own],
        competitors: [rival('a', [theirs])],
      }).tables.at(0) ?? fail();
    expect(table.gaps).toEqual([]);
    const cash = lineOf(table, 'deposit_offer:cash');
    expect(cash.cells['a']).toBe('not_covered');
    const unstated = lineOf(table, 'deposit_offer:not_stated');
    expect(unstated.cells).toEqual({ you: 'not_covered', a: 'covered' });
    expect(unstated.label).toContain('not stated');
  });

  it('an unclassified component has no line and is counted as unplaced', () => {
    const odd = promo('Odd', [{ vertical: 'casino', answers: {} }]);
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const table =
      compare({
        verticals: ['casino'],
        own: [own],
        competitors: [rival('a', [odd])],
      }).tables.at(0) ?? fail();
    expect(table.lines.map((l) => l.key)).toEqual(['deposit_offer:cash']);
    expect(table.unplaced).toEqual({ a: 1 });
  });

  it('names the unplaced promotions by id, each once, when ids are given', () => {
    const odd = promo('Odd', [
      { vertical: 'casino', answers: {} },
      { vertical: 'casino', answers: {} },
    ]);
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const table =
      compare({
        verticals: ['casino'],
        own: [odd, own],
        ownIds: ['own-odd', 'own-mine'],
        competitors: [rival('a', [odd])],
      }).tables.at(0) ?? fail();
    expect(table.unplaced).toEqual({ you: 2, a: 2 });
    expect(table.unplacedIds).toEqual({ you: ['own-odd'] });
  });

  it('claims no gap where your only promotions in a vertical could not be placed', () => {
    const odd = promo('Odd', [{ vertical: 'casino', answers: {} }]);
    const theirs = promo('Theirs', [{ vertical: 'casino', answers: deposit('free_spins') }]);
    const result = compare({
      verticals: ['casino'],
      own: [odd],
      competitors: [rival('a', [theirs])],
    });
    const table = result.tables.at(0) ?? fail();
    expect(table.youState).toBe('unplaced_only');
    expect(table.gaps).toEqual([]);
    expect(lineOf(table, 'deposit_offer:free_spins').cells).toEqual({
      you: 'not_placed',
      a: 'covered',
    });
    expect(summaryLine(table)).not.toContain('No gaps');
    expect(summaryLine(table)).toBe(
      'Gaps not counted: your promotions here could not be placed in a line.',
    );
    expect(result.ownUnplaced).toBe(1);
  });

  it('states whether your promotions in a vertical were placed', () => {
    const own = promo('Mine', [
      { vertical: 'casino', answers: deposit('cash') },
      { vertical: 'casino', answers: {} },
    ]);
    const theirs = promo('Theirs', [{ vertical: 'live_casino', answers: deposit('cash') }]);
    const result = compare({
      verticals: ['casino', 'live_casino'],
      own: [own],
      competitors: [rival('a', [theirs])],
    });
    expect(result.tables.map((t) => [t.vertical, t.youState])).toEqual([
      ['casino', 'placed'],
      ['live_casino', 'none'],
    ]);
    // Nothing of yours in live casino at all: a competitor's line there is a real gap.
    expect((result.tables.at(1) ?? fail()).gaps).toEqual(['deposit_offer:cash']);
    // One promotion with an unplaced component, counted once.
    expect(result.ownUnplaced).toBe(1);
  });

  it('counts an own promotion with an unplaced multi component once, not per table', () => {
    const odd = promo('Odd', [{ vertical: 'multi', answers: {} }]);
    const placed = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const result = compare({
      verticals: ['casino', 'live_casino'],
      own: [odd, placed],
      competitors: [],
    });
    expect(result.ownUnplaced).toBe(1);
    expect(result.tables.map((t) => t.unplaced)).toEqual([{ you: 1 }, { you: 1 }]);
  });

  it('has nothing to compare when the operator has no promotions', () => {
    const theirs = promo('Theirs', [{ vertical: 'casino', answers: deposit('cash') }]);
    const result = compare({
      verticals: ['casino', 'live_casino'],
      own: [],
      competitors: [rival('a', [theirs])],
    });
    expect(result.status).toBe('nothing_to_compare');
    expect(result.tables.every((t) => t.gaps.length === 0)).toBe(true);
  });

  it('takes no record status: the input carries only parsed promotions', () => {
    const input: Parameters<typeof compare>[0] = { verticals: [], own: [], competitors: [] };
    expect(Object.keys(input).sort()).toEqual(['competitors', 'own', 'verticals']);
    // @ts-expect-error a status field does not exist on CompareInput
    const withStatus: Parameters<typeof compare>[0] = { ...input, status: 'active' };
    expect(withStatus).toBeDefined();
  });
});

describe('promotion ids per line', () => {
  it('names, per party, the promotions that put a covered line there', () => {
    const welcome = promo('Welcome', [
      { vertical: 'casino', answers: deposit('bonus') },
      { vertical: 'casino', answers: deposit('free_spins') },
    ]);
    const reload = promo('Reload', [{ vertical: 'casino', answers: deposit('bonus') }]);
    const theirs = promo('Theirs', [{ vertical: 'casino', answers: deposit('bonus') }]);
    const table =
      compare({
        verticals: ['casino'],
        own: [welcome, reload],
        ownIds: ['own-1', 'own-2'],
        competitors: [{ ...rival('a', [theirs]), promotionIds: ['a-1'] }],
      }).tables.at(0) ?? fail();
    expect(lineOf(table, 'deposit_offer:bonus').promotionIds).toEqual({
      you: ['own-1', 'own-2'],
      a: ['a-1'],
    });
    // A cell that is not covered names nothing.
    expect(lineOf(table, 'deposit_offer:free_spins').promotionIds).toEqual({ you: ['own-1'] });
  });

  it('names a promotion once when two of its components make the same line', () => {
    const double = promo('Double', [
      { vertical: 'casino', answers: deposit('bonus') },
      { vertical: 'multi', answers: deposit('bonus') },
    ]);
    const table =
      compare({
        verticals: ['casino'],
        own: [double],
        ownIds: ['own-1'],
        competitors: [],
      }).tables.at(0) ?? fail();
    expect(lineOf(table, 'deposit_offer:bonus').promotionIds).toEqual({ you: ['own-1'] });
  });

  it('names nothing for a party whose ids were not given, or that is not compared', () => {
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const theirs = promo('Theirs', [{ vertical: 'casino', answers: deposit('cash') }]);
    const table =
      compare({
        verticals: ['casino'],
        own: [own],
        competitors: [
          rival('a', [theirs]),
          { ...rival('x', [theirs], { casino: 'absent' }), promotionIds: ['x-1'] },
        ],
      }).tables.at(0) ?? fail();
    const line = lineOf(table, 'deposit_offer:cash');
    expect(line.cells).toEqual({ you: 'covered', a: 'covered', x: 'absent' });
    expect(line.promotionIds).toEqual({});
  });

  it('refuses ids that do not match the promotions one to one', () => {
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    expect(() =>
      compare({ verticals: ['casino'], own: [own], ownIds: [], competitors: [] }),
    ).toThrow(/ids/);
    expect(() =>
      compare({
        verticals: ['casino'],
        own: [own],
        competitors: [{ ...rival('a', [own]), promotionIds: ['a-1', 'a-2'] }],
      }),
    ).toThrow(/ids/);
  });
});

describe('summaryLine', () => {
  it('says "No gaps." when there are none, and counts gaps otherwise', () => {
    const own = promo('Mine', [{ vertical: 'casino', answers: deposit('cash') }]);
    const table =
      compare({ verticals: ['casino'], own: [own], competitors: [] }).tables.at(0) ?? fail();
    expect(summaryLine(table)).toBe('No gaps.');
    const two = { ...table, gaps: ['a:b', 'c:d'] };
    expect(summaryLine(two)).toBe('2 real gaps.');
  });
});
