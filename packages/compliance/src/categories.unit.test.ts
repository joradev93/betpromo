import { describe, expect, it } from 'vitest';
import { checkSingleProduct } from './categories.ts';
import { bundledCategoryMap, loadRuleset } from './load.ts';
import { activated, promo } from './test-support.ts';

const ruleset = loadRuleset({
  regulatory: activated(['UKGC-BON-002']),
  categories: bundledCategoryMap(),
});
const rule = ruleset.byId('UKGC-BON-002') as Parameters<typeof checkSingleProduct>[0];
const check = (...verticals: string[]) =>
  checkSingleProduct(rule, promo(verticals.map((vertical) => ({ vertical }))), ruleset.categories);

describe('SINGLE_PRODUCT (UKGC-BON-002)', () => {
  it('flags betting plus casino, naming both categories', () => {
    const r = check('sports', 'casino');
    expect(r.outcome).toBe('breach');
    expect(r.outcome === 'breach' && r.detail).toMatch(/betting.*casino/);
  });

  it('passes two casino components', () => {
    expect(check('casino', 'casino').outcome).toBe('no_breach');
  });

  it('does not assess poker plus casino while poker is unmapped: not a flag, not a pass', () => {
    expect(check('poker', 'casino')).toMatchObject({
      outcome: 'not_assessed',
      reason: 'category_unmapped',
    });
  });

  it('does not assess casino plus live casino while live casino is unmapped', () => {
    expect(check('casino', 'live_casino')).toMatchObject({
      outcome: 'not_assessed',
      reason: 'category_unmapped',
    });
  });

  it('passes a promotion in one vertical even when that vertical is unmapped', () => {
    expect(check('live_casino', 'live_casino').outcome).toBe('no_breach');
    expect(check('poker').outcome).toBe('no_breach');
  });

  it('does not assess a multi component: it can span several categories', () => {
    expect(check('multi')).toMatchObject({ outcome: 'not_assessed', reason: 'category_unmapped' });
  });

  it('flags when mapped categories already exceed the limit, whatever poker maps to', () => {
    expect(check('sports', 'casino', 'poker').outcome).toBe('breach');
  });
});
