import { describe, expect, it } from 'vitest';
import { numberLines, pageLines, plainText, textOfRanges } from './lines.ts';

const PAGE = '# Weekly Cashback\n- Get 10% back on net losses\n\n[image: banner]\nCLAIM';
const NUMBERED = numberLines(PAGE);
const LINES = pageLines(NUMBERED);

describe('numberLines', () => {
  it('prefixes every line with its number from 1, empty lines included', () => {
    expect(numberLines('a\nb\n\nc')).toBe('1| a\n2| b\n3|\n4| c');
  });

  it('starts at a given number', () => {
    expect(numberLines('a\nb', 7)).toBe('7| a\n8| b');
  });
});

describe('pageLines and plainText', () => {
  it('reads the numbered lines back by number, without the prefix', () => {
    expect(LINES.get(1)).toBe('# Weekly Cashback');
    expect(LINES.get(3)).toBe('');
    expect(LINES.get(5)).toBe('CLAIM');
    expect(LINES.has(6)).toBe(false);
  });

  it('keeps the global numbers of a part of the page', () => {
    const part = NUMBERED.split('\n').slice(3).join('\n');
    expect([...pageLines(part).keys()]).toEqual([4, 5]);
  });

  it('gives the page text back, and leaves text without numbers unchanged', () => {
    expect(plainText(NUMBERED)).toBe(PAGE);
    expect(plainText(PAGE)).toBe(PAGE);
  });
});

describe('textOfRanges', () => {
  it('copies the lines of the ranges, without markers or empty lines, never reworded', () => {
    expect(textOfRanges([{ from: 1, to: 3 }], LINES)).toEqual({
      ok: true,
      text: 'Weekly Cashback\nGet 10% back on net losses',
    });
  });

  it('leaves out the lines in gaps between ranges', () => {
    const got = textOfRanges(
      [
        { from: 1, to: 2 },
        { from: 5, to: 5 },
      ],
      LINES,
    );
    expect(got).toEqual({ ok: true, text: 'Weekly Cashback\nGet 10% back on net losses\nCLAIM' });
  });

  it('sorts ranges given out of order', () => {
    const got = textOfRanges(
      [
        { from: 5, to: 5 },
        { from: 1, to: 1 },
      ],
      LINES,
    );
    expect(got).toEqual({ ok: true, text: 'Weekly Cashback\nCLAIM' });
  });

  it.each([
    ['no ranges', []],
    ['not a list', 'lines 1-2'],
    ['a range that is not {from, to}', [{ from: 1 }]],
    ['a number that is not whole', [{ from: 1.5, to: 2 }]],
    ['from after to', [{ from: 3, to: 2 }]],
    ['a line not on the page', [{ from: 4, to: 9 }]],
    [
      'overlapping ranges',
      [
        { from: 1, to: 3 },
        { from: 3, to: 4 },
      ],
    ],
    ['only empty lines', [{ from: 3, to: 3 }]],
  ])('rejects %s, with a reason', (_label, ranges) => {
    const got = textOfRanges(ranges, LINES);
    expect(got.ok).toBe(false);
    if (!got.ok) expect(got.reason).not.toBe('');
  });
});
