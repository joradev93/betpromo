import { describe, expect, it } from 'vitest';
import { changesKpi, competitorStatus, hasHistory, isResultCurrent, presenceOf } from './rules.ts';

const NOW = new Date('2026-11-30T12:00:00.000Z');
const hoursAgo = (h: number): string => new Date(NOW.getTime() - h * 3_600_000).toISOString();

describe('hasHistory', () => {
  it('needs two complete scans', () => {
    expect(hasHistory(0)).toBe(false);
    expect(hasHistory(1)).toBe(false);
    expect(hasHistory(2)).toBe(true);
  });
});

describe('competitorStatus', () => {
  it('is not_scanned with no scan', () => {
    expect(competitorStatus(undefined, NOW)).toBe('not_scanned');
  });

  it('is active for a complete scan 2h ago', () => {
    expect(competitorStatus({ finished_at: hoursAgo(2), complete: true }, NOW)).toBe('active');
  });

  it('is stale for a complete scan 40h ago', () => {
    expect(competitorStatus({ finished_at: hoursAgo(40), complete: true }, NOW)).toBe('stale');
  });

  it('is stale for an incomplete scan 1h ago (Review Focus 1)', () => {
    expect(competitorStatus({ finished_at: hoursAgo(1), complete: false }, NOW)).toBe('stale');
  });
});

describe('presenceOf', () => {
  const targets = ['casino', 'live_casino'] as const;

  it('is not_scanned with no complete scan', () => {
    expect(presenceOf(undefined, 'casino', targets)).toBe('not_scanned');
  });

  it('is not_scanned when the target does not read the vertical', () => {
    const counts = { by_vertical: { casino: 0 }, unknown: 0 };
    expect(presenceOf(counts, 'casino', ['live_casino'])).toBe('not_scanned');
  });

  it('is not_scanned when the scan did not count the vertical', () => {
    const counts = { by_vertical: { live_casino: 4 }, unknown: 0 };
    expect(presenceOf(counts, 'casino', targets)).toBe('not_scanned');
  });

  it('is absent for count 0 with unknown 0', () => {
    const counts = { by_vertical: { casino: 0 }, unknown: 0 };
    expect(presenceOf(counts, 'casino', targets)).toBe('absent');
  });

  it('is unknown for count 0 with unknown 2', () => {
    const counts = { by_vertical: { casino: 0 }, unknown: 2 };
    expect(presenceOf(counts, 'casino', targets)).toBe('unknown');
  });

  it('is present for count 3', () => {
    const counts = { by_vertical: { casino: 3 }, unknown: 2 };
    expect(presenceOf(counts, 'casino', targets)).toBe('present');
  });
});

describe('isResultCurrent', () => {
  const stored = {
    ruleset_version: 'v1',
    jurisdictions: ['UKGC', 'MGA'],
    checked_at: new Date('2026-11-30T10:00:00Z'),
    promotion_updated_at: new Date('2026-11-29T10:00:00Z'),
  };

  it('is not current when the promotion was edited after the check', () => {
    const edited = { ...stored, promotion_updated_at: new Date('2026-11-30T10:00:01Z') };
    expect(isResultCurrent(edited, { version: 'v1', jurisdictions: ['UKGC', 'MGA'] })).toBe(false);
    const same = { ...stored, promotion_updated_at: stored.checked_at };
    expect(isResultCurrent(same, { version: 'v1', jurisdictions: ['UKGC', 'MGA'] })).toBe(true);
  });

  it('is current for the same version and jurisdictions', () => {
    expect(isResultCurrent(stored, { version: 'v1', jurisdictions: ['UKGC', 'MGA'] })).toBe(true);
  });

  it('is not current for another version', () => {
    expect(isResultCurrent(stored, { version: 'v2', jurisdictions: ['UKGC', 'MGA'] })).toBe(false);
  });

  it('compares jurisdictions as sets', () => {
    expect(isResultCurrent(stored, { version: 'v1', jurisdictions: ['MGA', 'UKGC'] })).toBe(true);
  });

  it('is not current with one more jurisdiction', () => {
    expect(
      isResultCurrent(stored, { version: 'v1', jurisdictions: ['UKGC', 'MGA', 'Curacao'] }),
    ).toBe(false);
  });
});

describe('changesKpi', () => {
  it('has no value when no competitor has history', () => {
    expect(changesKpi([])).toEqual({ withHistory: 0, total: 0 });
    const kpi = changesKpi([
      { hasHistory: false, changed: 0 },
      { hasHistory: false, changed: 0 },
    ]);
    expect(kpi).toEqual({ withHistory: 0, total: 2 });
    expect('value' in kpi).toBe(false);
  });

  it('counts only the competitors with history (one of three)', () => {
    expect(
      changesKpi([
        { hasHistory: true, changed: 4 },
        { hasHistory: false, changed: 9 },
        { hasHistory: false, changed: 1 },
      ]),
    ).toEqual({ value: 4, withHistory: 1, total: 3 });
  });

  it('sums all three when all have history', () => {
    expect(
      changesKpi([
        { hasHistory: true, changed: 4 },
        { hasHistory: true, changed: 0 },
        { hasHistory: true, changed: 3 },
      ]),
    ).toEqual({ value: 7, withHistory: 3, total: 3 });
  });
});
