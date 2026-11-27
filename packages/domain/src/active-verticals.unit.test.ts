import { describe, expect, it } from 'vitest';
import { MVP_PRODUCTS, PRODUCTS, activeVerticals } from './catalogue.ts';

describe('activeVerticals', () => {
  it('maps products to verticals and always keeps multi (decision 18)', () => {
    expect([...activeVerticals(['casino'])]).toEqual(['casino', 'multi']);
    expect([...activeVerticals(['sports_betting'])]).toEqual(['sports', 'virtuals', 'multi']);
    expect([
      ...activeVerticals(['sports_betting', 'casino', 'live_casino', 'poker', 'bingo']),
    ]).toEqual(['sports', 'casino', 'live_casino', 'poker', 'bingo', 'virtuals', 'multi']);
  });

  it('enables casino and live casino only in the MVP (owner decision 2026-11-27)', () => {
    expect([...MVP_PRODUCTS]).toEqual(['casino', 'live_casino']);
    expect(MVP_PRODUCTS.every((p) => PRODUCTS.includes(p))).toBe(true);
    expect([...activeVerticals(MVP_PRODUCTS)]).toEqual(['casino', 'live_casino', 'multi']);
  });

  it('refuses an empty product list', () => {
    expect(() => activeVerticals([])).toThrow();
  });
});
