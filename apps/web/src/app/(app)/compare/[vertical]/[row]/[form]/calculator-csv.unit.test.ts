/**
 * The calculator as a CSV file (owner request, 2026-12-03): what the manager typed and the table,
 * to share with colleagues. Same words as the screen; the model's limits travel with the numbers.
 */
import { describe, expect, it } from 'vitest';
import { calculatorCsv } from './calculator-csv.ts';
import type { CompareRow } from './compare-table.ts';

describe('calculatorCsv', () => {
  const rows: CompareRow[] = [
    {
      key: 'money.value_at_min_deposit',
      section: 'money',
      label: 'Value at the minimum deposit',
      cells: ['700 – 850 AMD', '1,000 – 1,200 AMD'],
      trend: [undefined, { direction: 'up', text: '300 – 350 AMD more than Your draft' }],
    },
    {
      key: 'money.not_calculable',
      section: 'money',
      label: 'Not calculable',
      cells: [undefined, 'terms not stated, "max bonus"'],
    },
  ];
  const csv = calculatorCsv({
    columns: [
      { party: 'Your draft', name: 'Deposit offer' },
      { party: 'toto.example', name: 'Բոնուս' },
    ],
    assumptions: [
      ['RTP', '94% – 97%'],
      ['Players', '1,000'],
    ],
    tried: [['Level 1 · Wagering requirement', '5', '4']],
    rows,
    notes: ['Simple model: ignores busting, volatility and max-bet rules.'],
  });
  const lines = csv.replace(/^\uFEFF/, '').split('\r\n');

  it('starts with a byte order mark so a spreadsheet reads the Armenian names', () => {
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });

  it('lists the assumptions and the tried values first', () => {
    expect(lines.slice(0, 3)).toEqual(['Assumptions', 'RTP,94% – 97%', 'Players,"1,000"']);
    expect(lines).toContain('Your draft: tried values,Draft,Tried');
    expect(lines).toContain('Level 1 · Wagering requirement,5,4');
  });

  it('gives the table with each column, the arrows in words, and no blank for a missing value', () => {
    expect(lines).toContain('Term,Your draft · Deposit offer,toto.example · Բոնուս');
    expect(lines).toContain(
      'Value at the minimum deposit,700 – 850 AMD,"1,000 – 1,200 AMD (↑ 300 – 350 AMD more than Your draft)"',
    );
    expect(lines).toContain('Not calculable,nothing to show,"terms not stated, ""max bonus"""');
  });

  it('ends with the model limits', () => {
    expect(lines.at(-1)).toBe('Simple model: ignores busting, volatility and max-bet rules.');
  });
});
