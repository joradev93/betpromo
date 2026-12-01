/** The generation limits' shape (backlog design 2026-12-01, item 2). */
import { describe, expect, it } from 'vitest';
import { limitConflicts, parseLimits } from './limits.ts';

describe('parseLimits', () => {
  it('accepts no limit at all, and every limit at once', () => {
    expect(parseLimits({})).toEqual({});
    expect(
      parseLimits({
        min_wagering: 10,
        max_wagering: 35,
        max_bonus: { amount: 500, currency: 'GBP' },
        max_match_percent: 100,
        max_free_spins: 50,
      }),
    ).toEqual({
      min_wagering: 10,
      max_wagering: 35,
      max_bonus: { amount: 500, currency: 'GBP' },
      max_match_percent: 100,
      max_free_spins: 50,
    });
  });

  it('refuses zero, negative, a fractional spin count, an unknown key and a bad currency', () => {
    for (const bad of [
      { min_wagering: 0 },
      { max_wagering: -1 },
      { max_free_spins: 2.5 },
      { max_free_spins: 2_147_483_648 },
      { max_bonus: { amount: 100, currency: 'pounds' } },
      { max_bonus: { amount: 0, currency: 'GBP' } },
      { anything: 1 },
    ]) {
      expect(() => parseLimits(bad), JSON.stringify(bad)).toThrow();
    }
  });

  it('refuses a lowest wagering above the highest', () => {
    expect(() => parseLimits({ min_wagering: 40, max_wagering: 35 })).toThrow(/lowest wagering/);
    expect(parseLimits({ min_wagering: 35, max_wagering: 35 })).toEqual({
      min_wagering: 35,
      max_wagering: 35,
    });
  });
});

describe('limitConflicts', () => {
  const rule = (id: string, max: number, status = 'active') => ({
    id,
    template: 'MAX_WAGERING',
    status,
    value: { max },
  });

  it('names an active wagering rule whose maximum is below the lowest wagering', () => {
    expect(
      limitConflicts({ min_wagering: 40 }, [rule('OWN-003', 35), rule('OWN-004', 50)]),
    ).toEqual([{ limit: 'min_wagering', rule_id: 'OWN-003', max: 35 }]);
  });

  it('a rule maximum at or above the limit, a pending rule, or no lowest wagering: no conflict', () => {
    expect(limitConflicts({ min_wagering: 35 }, [rule('OWN-003', 35)])).toEqual([]);
    expect(limitConflicts({ min_wagering: 40 }, [rule('OWN-003', 35, 'pending')])).toEqual([]);
    expect(limitConflicts({ max_wagering: 40 }, [rule('OWN-003', 35)])).toEqual([]);
  });
});
