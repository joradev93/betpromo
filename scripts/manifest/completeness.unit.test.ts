import { describe, expect, it } from 'vitest';
import { completeness } from './completeness.ts';

const base = 'https://totogaming.am/hy/promotions/all';

describe('completeness (G7, owner decision D13)', () => {
  it('matches a human entry by URL first, else by normalised name', () => {
    const result = completeness(
      [{ name: 'Cashback Sport' }, { url: 'https://totogaming.am/promotion/x' }],
      [
        { key: '1', name: 'CASHBACK  sport', page_url: 'https://totogaming.am/a' },
        { key: '2', page_url: 'https://www.totogaming.am/promotion/x/' },
      ],
      base,
    );
    expect(result).toMatchObject({ matched: 2, total: 2, ratio: 1, missing: [], extras: [] });
  });

  it('lists extras separately; they never raise completeness', () => {
    const result = completeness(
      [{ name: 'A' }, { name: 'B' }],
      [
        { key: '1', name: 'A', page_url: 'https://x.am/a' },
        { key: '2', name: 'Z', page_url: 'https://x.am/z' },
      ],
      'https://x.am/p',
    );
    expect(result.ratio).toBe(0.5);
    expect(result.missing).toEqual([{ name: 'B' }]);
    expect(result.extras.map((e) => e.key)).toEqual(['2']);
  });

  it('matches one item to one human entry only', () => {
    const result = completeness(
      [{ name: 'A' }, { name: 'A' }],
      [{ key: '1', name: 'A', page_url: 'https://x.am/a' }],
      'https://x.am/p',
    );
    expect(result.matched).toBe(1);
  });
});
