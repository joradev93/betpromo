import { describe, expect, it } from 'vitest';
import { scanLimits } from './limits.ts';

describe('scanLimits', () => {
  it('defaults to 5 / 10 / 150', () => {
    expect(scanLimits({})).toEqual({ runUsd: 5, monthUsd: 10, modelCalls: 150 });
  });

  it('reads the three env names', () => {
    expect(
      scanLimits({
        BETPROMO_SCAN_RUN_LIMIT_USD: '7.5',
        BETPROMO_SCAN_MONTH_LIMIT_USD: '20',
        BETPROMO_SCAN_MAX_MODEL_CALLS: '40',
      }),
    ).toEqual({ runUsd: 7.5, monthUsd: 20, modelCalls: 40 });
  });

  it.each(['abc', '0', '-1', '', 'Infinity', 'NaN'])('falls back to the default for %j', (v) => {
    expect(
      scanLimits({
        BETPROMO_SCAN_RUN_LIMIT_USD: v,
        BETPROMO_SCAN_MONTH_LIMIT_USD: v,
        BETPROMO_SCAN_MAX_MODEL_CALLS: v,
      }),
    ).toEqual({ runUsd: 5, monthUsd: 10, modelCalls: 150 });
  });

  it('a fractional call count falls back (calls are whole)', () => {
    expect(scanLimits({ BETPROMO_SCAN_MAX_MODEL_CALLS: '2.5' }).modelCalls).toBe(150);
  });
});
