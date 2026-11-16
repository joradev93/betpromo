import { describe, expect, it } from 'vitest';
import { NIGHT_WINDOW, nightPlan } from './schedule.ts';

describe('nightPlan', () => {
  it('spreads targets evenly over the night window, sorted by id', () => {
    expect(NIGHT_WINDOW).toEqual({ startHour: 2, endHour: 5 });
    expect(nightPlan('2026-11-16', ['c', 'a', 'b'], 0)).toEqual([
      { competitor_id: 'a', run_after: '2026-11-16T02:00:00.000Z' },
      { competitor_id: 'b', run_after: '2026-11-16T03:00:00.000Z' },
      { competitor_id: 'c', run_after: '2026-11-16T04:00:00.000Z' },
    ]);
  });

  it('reads the window in the worker machine local time', () => {
    // Armenia is UTC+4: 02:00 local on the 16th is 22:00 UTC on the 15th.
    expect(nightPlan('2026-11-16', ['a', 'b'], 240)).toEqual([
      { competitor_id: 'a', run_after: '2026-11-15T22:00:00.000Z' },
      { competitor_id: 'b', run_after: '2026-11-15T23:30:00.000Z' },
    ]);
  });

  it('plans nothing for no targets', () => {
    expect(nightPlan('2026-11-16', [], 0)).toEqual([]);
  });

  it('is deterministic', () => {
    const ids = ['x', 'y', 'z', 'w'];
    expect(nightPlan('2026-11-16', ids, 240)).toEqual(nightPlan('2026-11-16', [...ids], 240));
  });

  it('refuses a night that is not a date', () => {
    expect(() => nightPlan('16/11/2026', ['a'], 0)).toThrow(/YYYY-MM-DD/);
  });
});
