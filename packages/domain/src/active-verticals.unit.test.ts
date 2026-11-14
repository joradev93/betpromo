import { describe, expect, it } from 'vitest';
import { activeVerticals } from './catalogue.ts';

describe('activeVerticals', () => {
  it('maps products to verticals and always keeps multi (decision 18)', () => {
    expect([...activeVerticals(['casino'])]).toEqual(['casino', 'multi']);
    expect([...activeVerticals(['sports_betting'])]).toEqual(['sports', 'virtuals', 'multi']);
    expect([
      ...activeVerticals(['sports_betting', 'casino', 'live_casino', 'poker', 'bingo']),
    ]).toEqual(['sports', 'casino', 'live_casino', 'poker', 'bingo', 'virtuals', 'multi']);
  });

  it('refuses an empty product list', () => {
    expect(() => activeVerticals([])).toThrow();
  });
});
