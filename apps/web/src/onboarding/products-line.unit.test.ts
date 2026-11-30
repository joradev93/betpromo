import { describe, expect, it } from 'vitest';
import { productsLine } from './products-line.ts';

describe('productsLine', () => {
  it('names both products', () => {
    expect(productsLine(['casino', 'live_casino'])).toBe(
      '2 product types selected — casino and live casino promotions will be read.',
    );
  });
  it('names casino only', () => {
    expect(productsLine(['casino'])).toBe(
      '1 product type selected — casino promotions will be read.',
    );
  });
  it('asks for a choice when empty', () => {
    expect(productsLine([])).toBe('Choose at least one product type.');
  });
});
