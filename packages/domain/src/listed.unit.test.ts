import { describe, expect, it } from 'vitest';
import { parseListed } from './listed.ts';

describe('parseListed (a promotion found on a list page or list endpoint)', () => {
  it('holds the name, and the link to its own page when the source gives one', () => {
    expect(parseListed({ name: 'Weekly Cashback' })).toEqual({ name: 'Weekly Cashback' });
    expect(
      parseListed({ name: 'Weekly Cashback', url: 'https://example.com/promo/cashback' }),
    ).toEqual({ name: 'Weekly Cashback', url: 'https://example.com/promo/cashback' });
  });

  it('carries no logic, terms or values: a card never feeds promotion logic', () => {
    for (const extra of [
      { components: [] },
      { raw_text: 'Get 10% back' },
      { ends_on: '2026-12-01' },
      { currency: 'GBP' },
    ]) {
      expect(() => parseListed({ name: 'Weekly Cashback', ...extra })).toThrow();
    }
  });

  it('rejects an empty name and a malformed link', () => {
    expect(() => parseListed({ name: '' })).toThrow();
    expect(() => parseListed({ name: 'X', url: 'not a link' })).toThrow();
  });
});
