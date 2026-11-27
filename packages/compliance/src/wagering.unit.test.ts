import { describe, expect, it } from 'vitest';
import { checkMaxWagering } from './wagering.ts';
import { ACME_INT_001, promo, ruleOf } from './test-support.ts';

const cap = (value: Record<string, unknown>) =>
  ruleOf({ ...ACME_INT_001, value }) as Parameters<typeof checkMaxWagering>[0];
const max35 = cap({ max: 35 });

const outcome = (r: ReturnType<typeof checkMaxWagering>) =>
  r.outcome === 'not_assessed' || r.outcome === 'not_applicable'
    ? `${r.outcome}:${r.reason}`
    : r.outcome;

describe('MAX_WAGERING', () => {
  it('flags a component above the cap and names both numbers', () => {
    const r = checkMaxWagering(max35, promo([{ wagering_requirement: 40 }]));
    expect(r.outcome).toBe('breach');
    expect(r.outcome === 'breach' && r.detail).toMatch(/40x.*35x/);
  });

  it('passes a component at the cap', () => {
    expect(outcome(checkMaxWagering(max35, promo([{ wagering_requirement: 35 }])))).toBe(
      'no_breach',
    );
  });

  it('checks every level of a component', () => {
    const p = promo([
      {
        levels: [
          { condition: 'deposit 20', wagering_requirement: 30 },
          { condition: 'deposit 100', wagering_requirement: 40 },
        ],
      },
    ]);
    expect(outcome(checkMaxWagering(max35, p))).toBe('breach');
  });

  const mixed = promo([{ wagering_requirement: 40 }, { is_wager_free: true }]);

  it('returns not assessed when per component and per offer can disagree', () => {
    expect(outcome(checkMaxWagering(max35, mixed))).toBe('not_assessed:wagering_scope_unresolved');
  });

  it('applies one reading when the rule resolves the scope', () => {
    expect(outcome(checkMaxWagering(cap({ max: 35, scope: 'component' }), mixed))).toBe('breach');
    // The whole offer's wagering needs each part's value, which the engine does not compute.
    expect(outcome(checkMaxWagering(cap({ max: 35, scope: 'offer' }), mixed))).toBe(
      'not_assessed:not_stated',
    );
  });

  it('flags when every stated part is above the cap: both readings agree', () => {
    const p = promo([{ wagering_requirement: 40 }, { wagering_requirement: 50 }]);
    expect(outcome(checkMaxWagering(max35, p))).toBe('breach');
  });

  it('passes when every stated part is within the cap, wager-free counting as 0', () => {
    const p = promo([{ wagering_requirement: 20 }, { is_wager_free: true }]);
    expect(outcome(checkMaxWagering(max35, p))).toBe('no_breach');
  });

  it('does not flag 40x beside a part that states no wagering: the offer reading is unknown', () => {
    const p = promo([{ wagering_requirement: 40 }, { spins_count: 50 }]);
    expect(outcome(checkMaxWagering(max35, p))).toBe('not_assessed:wagering_scope_unresolved');
    expect(outcome(checkMaxWagering(cap({ max: 35, scope: 'component' }), p))).toBe('breach');
  });

  it('does not pass 30x beside a part that states no wagering: that part was not checked', () => {
    const p = promo([{ wagering_requirement: 30 }, { spins_count: 50 }]);
    const r = checkMaxWagering(max35, p);
    expect(outcome(r)).toBe('not_assessed:not_stated');
    expect(r.outcome === 'not_assessed' && r.detail).toContain('component 2');
  });

  it('does not assess a promotion that states no wagering', () => {
    expect(outcome(checkMaxWagering(max35, promo([{ spins_count: 50 }])))).toBe(
      'not_assessed:not_stated',
    );
  });

  it('does not compare against a cap stated on another basis', () => {
    const onBonus = cap({ max: 10, basis: 'bonus' });
    const p = (fields: Record<string, unknown>) => promo([{ wagering_requirement: 8, ...fields }]);
    expect(
      outcome(checkMaxWagering(onBonus, p({ wagering_applies_to: 'deposit_and_bonus' }))),
    ).toBe('not_assessed:wagering_basis_unknown');
    expect(outcome(checkMaxWagering(onBonus, p({ wagering_applies_to: 'bonus' })))).toBe(
      'no_breach',
    );
    expect(outcome(checkMaxWagering(onBonus, p({})))).toBe('not_assessed:wagering_basis_unknown');
  });

  it('flags on another basis part when a part on the rule basis already breaches', () => {
    const onBonus = cap({ max: 10, basis: 'bonus', scope: 'component' });
    const p = promo([
      { wagering_requirement: 30, wagering_applies_to: 'bonus' },
      { wagering_requirement: 5 },
    ]);
    expect(outcome(checkMaxWagering(onBonus, p))).toBe('breach');
  });

  it('only reads components in the rule verticals', () => {
    const liveOnly = ruleOf({ ...ACME_INT_001, verticals: ['live_casino'] }) as typeof max35;
    expect(outcome(checkMaxWagering(liveOnly, promo([{ wagering_requirement: 40 }])))).toBe(
      'not_applicable:verticals_out_of_scope',
    );
  });
});
