import { describe, expect, it } from 'vitest';
import { readCell, type CellKind, type CellRead } from './cells.ts';

const ok = (value: unknown, currency?: string): CellRead =>
  currency === undefined ? { ok: true, value } : { ok: true, value, currency };
const no: CellRead = { ok: false };

const ROWS: readonly (readonly [CellKind, string, CellRead])[] = [
  ['multiplier', '35x', ok(35)],
  ['multiplier', '35 x', ok(35)],
  ['multiplier', 'x35', ok(35)],
  ['multiplier', '35', ok(35)],
  ['multiplier', '35,5x', ok(35.5)],
  ['multiplier', 'see terms', no],
  ['percent', '100%', ok(100)],
  ['percent', '100', ok(100)],
  ['percent', '12,5 %', ok(12.5)],
  ['percent', '-5%', no],
  ['money', '£20', ok(20, 'GBP')],
  ['money', '20 GBP', ok(20, 'GBP')],
  ['money', '€1.000,50', ok(1000.5, 'EUR')],
  ['money', '$50', ok(50)],
  ['money', '20 JPY', ok(20, 'JPY')],
  ['money', '20 AMD', ok(20, 'AMD')],
  ['money', '20 XYZ', no],
  ['money', '20 fee', no],
  ['money', '20 jpy', no],
  ['money', '500 all', no],
  ['money', '£20 GBP', no],
  ['currency', 'JPY', ok('JPY')],
  ['currency', 'jpy', no],
  ['money', '1,000', ok(1000)],
  ['money', '1,000.50', ok(1000.5)],
  ['money', '1.000', no],
  ['money', '1 000', ok(1000)],
  ['money', '12 345,50 €', ok(12345.5, 'EUR')],
  // Three digits after the mark: a decimal or another thousands group? The cell does not say.
  ['money', '1 000.000', no],
  ['money', '1 000,000', no],
  ['money', '1 000.5', ok(1000.5)],
  ['money', '10 20', no],
  ['multiplier', '3 5x', no],
  ['money', 'free', no],
  ['odds', '1.5', ok(1.5)],
  ['odds', '1/2', ok(1.5)],
  ['odds', '1.0', no],
  ['odds', '0/1', no],
  ['odds', '1/0', no],
  ['count', '7', ok(7)],
  ['count', '7 days', no],
  ['count', '7.5', no],
  ['boolean', 'Yes', ok(true)],
  ['boolean', 'yes', ok(true)],
  ['boolean', 'Y', ok(true)],
  ['boolean', 'true', ok(true)],
  ['boolean', '1', ok(true)],
  ['boolean', 'No', ok(false)],
  ['boolean', 'no', ok(false)],
  ['boolean', 'N', ok(false)],
  ['boolean', 'false', ok(false)],
  ['boolean', '0', ok(false)],
  ['boolean', 'maybe', no],
  ['text_list', 'Slots, Roulette; Blackjack', ok(['Slots', 'Roulette', 'Blackjack'])],
  ['text_list', 'Slots, Slots', ok(['Slots'])],
  ['text_list', 'Starburst\nBook of Dead\r\nSlots', ok(['Starburst', 'Book of Dead', 'Slots'])],
  ['date', '2026-12-24', ok('2026-12-24')],
  ['date', '24/12/2026', ok('2026-12-24')],
  ['date', '05/05/2026', ok('2026-05-05')],
  ['date', '03/04/2026', no],
  ['date', '12/24/2026', no],
  ['date', '31/02/2026', no],
  ['url', 'https://x.com/t', ok('https://x.com/t')],
  ['url', 'x.com/t', no],
  ['currency', 'GBP', ok('GBP')],
  ['currency', 'gbp', no],
  ['currency', '£', ok('GBP')],
  ['currency', '€', ok('EUR')],
  ['currency', '$', no],
  ['text', '  Spins  ', ok('Spins')],
];

describe('readCell', () => {
  it.each(ROWS)('%s %j', (kind, text, expected) => {
    expect(readCell(kind, text)).toEqual(expected);
  });

  it.each([
    ['7 days', ['day', 'days'], ok(7)],
    ['1 day', ['day', 'days'], ok(1)],
    ['50 Free Spins', ['spin', 'spins', 'fs', 'free spins'], ok(50)],
    ['50 FS', ['spin', 'spins', 'fs', 'free spins'], ok(50)],
    ['48 hours', ['day', 'days'], no],
    ['7 days', ['spin', 'spins'], no],
    ['7', ['day', 'days'], ok(7)],
  ] as const)('count %j with the units %j', (text, units, expected) => {
    expect(readCell('count', text, units)).toEqual(expected);
  });

  it('never returns undefined for a kind it does not know', () => {
    expect(readCell('contribution_map' as CellKind, '100%')).toEqual(no);
  });

  it.each([
    'money',
    'percent',
    'multiplier',
    'odds',
    'count',
    'boolean',
    'text',
    'text_list',
    'date',
    'url',
    'currency',
  ] as const)('%s: an empty cell is not readable', (kind) => {
    expect(readCell(kind, '')).toEqual(no);
    expect(readCell(kind, '   ')).toEqual(no);
  });
});
