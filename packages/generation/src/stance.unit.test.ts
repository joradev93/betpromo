/** The stance rules as documented in stance.ts, worked by hand. */
import { FIELD_KIND } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { DIRECTED_FIELDS, aggressiveValue, bestValue, conservativeValue } from './stance.ts';

describe('conservative: the median competitor value', () => {
  it('odd count: the middle value', () => {
    expect(conservativeValue('spins_count', [20, 50, 30])).toBe(30);
    expect(conservativeValue('wagering_requirement', [35, 30, 40])).toBe(35);
  });

  it('even count: the less generous of the two middle values, which a competitor states', () => {
    // More spins are better: of 20 and 50, 20 is less generous.
    expect(conservativeValue('spins_count', [50, 20])).toBe(20);
    // Lower wagering is better: of 30 and 40, 40 is less generous.
    expect(conservativeValue('wagering_requirement', [30, 40])).toBe(40);
  });

  it('one value: that value', () => {
    expect(conservativeValue('max_win', [100])).toBe(100);
  });

  it('no values: an error, never a filler', () => {
    expect(() => conservativeValue('max_win', [])).toThrow();
  });
});

describe('aggressive: 10% better for the player than the best competitor value', () => {
  it('higher is better: the best is the highest, rounded up to whole units', () => {
    expect(bestValue('spins_count', [20, 50])).toBe(50);
    expect(aggressiveValue('spins_count', [20, 50])).toBe(55);
    expect(aggressiveValue('max_bonus', [100, 45])).toBe(110);
    expect(aggressiveValue('max_bonus', [45])).toBe(50); // 49.5 → 50
  });

  it('lower is better: the best is the lowest, rounded down', () => {
    expect(aggressiveValue('wagering_requirement', [35, 30, 40])).toBe(27);
    expect(aggressiveValue('min_deposit', [20, 10])).toBe(9);
    expect(aggressiveValue('wagering_requirement', [35])).toBe(31); // 31.5 → 31
  });

  it('exact arithmetic: 10% of 10 is 1, never 2 from a rounding error', () => {
    expect(aggressiveValue('cashback_percent', [10])).toBe(11);
    expect(aggressiveValue('max_bonus', [1000])).toBe(1100);
  });

  it('a value with cents stays on the cents grid', () => {
    expect(aggressiveValue('spin_value', [0.2, 0.1])).toBe(0.22);
    expect(aggressiveValue('min_odds', [1.5, 2])).toBe(1.35);
  });

  it('at least one unit better', () => {
    expect(aggressiveValue('spins_count', [5])).toBe(6); // 5.5 → 6
    expect(aggressiveValue('expiry_days', [1])).toBe(2);
    expect(aggressiveValue('wagering_requirement', [5])).toBe(4);
  });

  it('a count is always whole', () => {
    expect(Number.isInteger(aggressiveValue('spins_count', [7]))).toBe(true);
  });

  it('stops at the floor or cap; a best value already there is matched', () => {
    expect(aggressiveValue('wagering_requirement', [0, 10])).toBe(0);
    expect(aggressiveValue('min_legs', [1])).toBe(1);
    expect(aggressiveValue('min_odds', [1.01])).toBe(1.01);
    expect(aggressiveValue('cashback_percent', [100])).toBe(100);
    expect(aggressiveValue('cashback_percent', [95])).toBe(100);
  });

  it('wagering never goes below 1x, and a positive minimum never becomes 0 (review finding 8)', () => {
    expect(aggressiveValue('wagering_requirement', [1])).toBe(1);
    expect(aggressiveValue('wagering_requirement', [2])).toBe(1);
    expect(aggressiveValue('wagering_requirement', [1.05])).toBe(1);
    expect(aggressiveValue('min_deposit', [0.01])).toBe(0.01);
    expect(aggressiveValue('min_deposit', [1])).toBe(1);
    expect(aggressiveValue('min_stake', [0.1])).toBe(0.09);
    // A competitor that states 0 is matched.
    expect(aggressiveValue('min_deposit', [0, 5])).toBe(0);
  });
});

describe('only fields with a direction for the player are generated', () => {
  it('every directed field is numeric', () => {
    for (const field of DIRECTED_FIELDS) {
      expect(['money', 'percent', 'multiplier', 'count', 'odds']).toContain(FIELD_KIND[field]);
    }
  });

  it('a field whose better value is unclear is not directed', () => {
    for (const field of ['original_odds', 'duration_days', 'seed_amount', 'current_value']) {
      expect(DIRECTED_FIELDS as readonly string[]).not.toContain(field);
    }
  });
});
