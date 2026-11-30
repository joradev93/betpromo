import type { DiffItem, ScanResult } from '@betpromo/identity';
import { emptyState } from '@betpromo/identity';
import { listed, makePromotion, observed, recordOf } from '@betpromo/identity/test-support';
import { describe, expect, it } from 'vitest';
import { changeRows, isBaseline, verticalCounts } from './change-log.ts';

const casino = makePromotion({
  name: 'Casino Cashback',
  components: [{ vertical: 'casino', answers: { effect: 'share_back' } }],
});
const multi = makePromotion({
  name: 'Welcome Pack',
  components: [{ vertical: 'multi', answers: { effect: 'share_back' } }],
});

describe('isBaseline', () => {
  it('is true for a competitor with no stored pages', () => {
    expect(isBaseline(emptyState('c'))).toBe(true);
  });
  it('is false once a page is stored', () => {
    const state = { ...emptyState('c'), pages: [{ url: 'u', text_hash: 'h', observations: [] }] };
    expect(isBaseline(state)).toBe(false);
  });
});

describe('changeRows', () => {
  const record = recordOf('p1', observed(casino));
  const result = (diffs: DiffItem[], provisional: ScanResult['provisional'] = []): ScanResult => ({
    state: { ...emptyState('c'), promotions: [record] },
    diffs,
    provisional,
  });

  it('takes the name of a changed diff from the state record', () => {
    const diff: DiffItem = { kind: 'changed', promotion_id: 'p1', field: 'x', from: 1, to: 2 };
    expect(changeRows(result([diff]))).toEqual([
      { promotion_id: 'p1', name: 'Casino Cashback', diff },
    ]);
  });

  it('takes the name of a new diff from the diff', () => {
    const diff: DiffItem = { kind: 'new', promotion_id: 'p9', name: 'Fresh' };
    expect(changeRows(result([diff]))).toEqual([{ promotion_id: 'p9', name: 'Fresh', diff }]);
  });

  it('carries signature and score of a provisional match', () => {
    const diff: DiffItem = { kind: 'changed', promotion_id: 'p1', field: 'x' };
    const rows = changeRows(result([diff], [{ promotion_id: 'p1', signature: 's', score: 0.7 }]));
    expect(rows[0]?.provisional).toEqual({ signature: 's', score: 0.7 });
  });
});

describe('verticalCounts', () => {
  it('counts per active vertical, counts multi in each, and counts list-only as unknown', () => {
    const counts = verticalCounts(
      [observed(casino), observed(multi), listed('Only a card')],
      ['casino', 'live_casino'],
    );
    expect(counts).toEqual({ by_vertical: { casino: 2, live_casino: 1 }, unknown: 1 });
  });
});
