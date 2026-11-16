import { describe, expect, it } from 'vitest';
import { formatScorecard } from './report.ts';
import { scoreParserOutput } from './score.ts';

const empty = scoreParserOutput([], [], 'x', '');

describe('formatScorecard: not written by rule', () => {
  it('prints the count after invented fields, per fixture and in the total, and lists the paths', () => {
    const notWritten = new Map([
      ['a', ['Promo/components[0].mechanic', 'Promo/components[1].levels[0].rewards']],
    ]);
    const out = formatScorecard(
      [
        ['a', empty],
        ['b', empty],
      ],
      [],
      notWritten,
    );
    const lines = out.split('\n');
    const counts = lines.filter((l) => l.includes('not written by rule  '));
    expect(counts.map((l) => l.trim())).toEqual([
      'not written by rule  2',
      'not written by rule  0',
      'not written by rule  2',
    ]);
    const invented = lines.findIndex((l) => l.trim().startsWith('invented fields   '));
    expect(lines[invented + 1]?.trim()).toBe('not written by rule  2');
    expect(out).toContain('  a: Promo/components[0].mechanic');
    expect(out).toContain('  a: Promo/components[1].levels[0].rewards');
  });

  it('prints a dash in the section when the gate dropped nothing', () => {
    const out = formatScorecard([['a', empty]], []);
    const at = out.indexOf('not written by rule (');
    expect(at).toBeGreaterThan(-1);
    expect(out.slice(at).split('\n')[1]).toBe('  —');
  });
});
