/**
 * The line's comparison table (owner request, 2026-12-03): every term of every promotion on the
 * line side by side. First column the term, then the draft, your promotions and each competitor's.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { CompareColumn } from './compare-table.ts';
import { compareRows, orderColumns } from './compare-table.ts';

const tournament = (name: string, fields: Record<string, unknown>, extra = {}): ParsedPromotion =>
  parsePromotion({
    name,
    raw_text: `${name}\nPlay and rank. Win cash prizes.`,
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'play', evidence: 'Play' },
          earned_when: { value: 'rank', evidence: 'rank' },
          reward_form: { value: 'cash', evidence: 'cash prizes' },
        },
        ...fields,
      },
    ],
    ...extra,
  });

const column = (
  kind: CompareColumn['kind'],
  label: string,
  promotion: ParsedPromotion,
): CompareColumn => ({ id: `${kind}-${label}`, kind, party: label, promotion, onLine: [0] });

const draft = column(
  'draft',
  'Your draft',
  tournament('Draft', { prize_pool: 30_000_000, places_paid: 100 }, { currency: 'AMD' }),
);
const own = column(
  'you',
  'You',
  tournament(
    'Dice fest',
    { prize_pool: 14_500_000, eligible_games: ['Nardi'] },
    {
      currency: 'AMD',
      starts_on: '2026-02-01',
    },
  ),
);
const rival = column(
  'competitor',
  'toto.example',
  tournament('Slot royal', { prize_pool: 415_000_000, places_paid: 500 }, { currency: 'AMD' }),
);

const row = (rows: ReturnType<typeof compareRows>, label: string) =>
  rows.find((r) => r.label === label);

describe('the comparison table', () => {
  it('puts the draft first, then your promotions, then each competitor', () => {
    expect(orderColumns([rival, own, draft]).map((c) => c.kind)).toEqual([
      'draft',
      'you',
      'competitor',
    ]);
  });

  it('has one row per term, a cell per promotion, and no value where none is stated', () => {
    const rows = compareRows([draft, own, rival]);
    expect(row(rows, 'Prize pool')?.cells).toEqual([
      '30,000,000 AMD',
      '14,500,000 AMD',
      '415,000,000 AMD',
    ]);
    expect(row(rows, 'Places paid')?.cells).toEqual(['100', undefined, '500']);
    expect(row(rows, 'Start date')?.cells).toEqual([undefined, '1 Feb 2026', undefined]);
  });

  it('lists how each offer works first, then the whole offer, then the values in one order', () => {
    const sections = compareRows([draft, own, rival]).map((r) => r.section);
    const firstOf = (s: string) => sections.indexOf(s as never);
    expect(firstOf('why')).toBeLessThan(firstOf('offer'));
    expect(firstOf('offer')).toBeLessThan(firstOf('component'));
    const rows = compareRows([draft, own, rival]);
    expect(row(rows, 'Paid as')?.cells).toEqual(['cash', 'cash', 'cash']);
    expect(row(rows, 'Games')?.cells).toEqual([undefined, 'Nardi', undefined]);
  });

  it('keeps key terms nobody states, and leaves out a term nobody states that is not key', () => {
    const rows = compareRows([draft, own, rival]);
    expect(row(rows, 'Days to use it')?.cells).toEqual([undefined, undefined, undefined]);
    expect(row(rows, 'Wagering requirement')).toBeUndefined();
  });

  it('lines up levels by number, with each condition', () => {
    const levelled = (name: string, levels: unknown[]) =>
      column('competitor', name, tournament(name, { levels }, { currency: 'AMD' }));
    const rows = compareRows([
      levelled('a.example', [
        { condition: 'First', max_win: 3000 },
        { condition: 'Second', max_win: 30000 },
      ]),
      levelled('b.example', [
        { condition: 'Day 1', max_win: 5000 },
        { condition: 'Day 2', max_win: 6000 },
      ]),
    ]);
    const level2 = rows.findIndex((r) => r.label === 'Level 2');
    expect(rows[level2]?.cells).toEqual(['Second', 'Day 2']);
    expect(rows[level2 + 1]).toMatchObject({
      label: 'Maximum win',
      cells: ['30,000 AMD', '6,000 AMD'],
    });
  });
});

describe('Compare all is about terms', () => {
  it('shows a term stated on the offer by one and on the part by another in one row (user test 8)', () => {
    const onOffer = column(
      'draft',
      'Your draft',
      tournament('Draft', { places_paid: 10 }, { min_deposit: 1000 }),
    );
    const onPart = column(
      'competitor',
      'toto',
      tournament('Toto', { places_paid: 10, min_deposit: 1000 }),
    );
    const rows = compareRows([onOffer, onPart]);
    const min = rows.filter((r) => r.label === 'Minimum deposit');
    expect(min).toHaveLength(1);
    expect(min[0]?.cells[0]).toBeDefined();
    expect(min[0]?.cells[0]).toBe(min[0]?.cells[1]);
  });

  it('has no money rows: they live in the calculator', () => {
    const rows = compareRows([draft, own, rival]);
    expect(rows.some((r) => r.section === ('money' as never))).toBe(false);
  });
});
