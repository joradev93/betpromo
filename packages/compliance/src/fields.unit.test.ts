import { describe, expect, it } from 'vitest';
import { checkConditionalField, checkRequiredField } from './fields.ts';
import { ACME_INT_001, promo, ruleOf } from './test-support.ts';

const rule = (template: string, value: Record<string, unknown>) =>
  ruleOf({ ...ACME_INT_001, template, value }) as never;

describe('REQUIRED_FIELD', () => {
  const required = rule('REQUIRED_FIELD', {
    required: [['wagering_requirement', 'is_wager_free'], ['expiry_days']],
  });

  it('passes when every component states one field of each requirement', () => {
    const p = promo([
      { wagering_requirement: 35, expiry_days: 7 },
      { is_wager_free: true, expiry_days: 7 },
    ]);
    expect(checkRequiredField(required, p).outcome).toBe('no_breach');
  });

  it('flags a component that leaves a requirement out, naming the field', () => {
    const p = promo([{ wagering_requirement: 35, expiry_days: 7 }, { is_wager_free: true }]);
    const r = checkRequiredField(required, p);
    expect(r.outcome).toBe('breach');
    expect(r.outcome === 'breach' && r.detail).toContain('expiry_days');
  });

  it('counts a field set in every level as stated', () => {
    const p = promo([
      {
        is_wager_free: true,
        levels: [
          { condition: 'deposit 20', expiry_days: 7 },
          { condition: 'deposit 50', expiry_days: 14 },
        ],
      },
    ]);
    expect(checkRequiredField(required, p).outcome).toBe('no_breach');
  });

  it('checks a promotion-level field on the promotion', () => {
    const terms = rule('REQUIRED_FIELD', { required: [['terms_url']] });
    expect(checkRequiredField(terms, promo([{}])).outcome).toBe('breach');
    expect(
      checkRequiredField(terms, promo([{}], { terms_url: 'https://op.example/terms' })).outcome,
    ).toBe('no_breach');
  });

  it('accepts a field that is both promotion- and component-level on the promotion', () => {
    const deposit = rule('REQUIRED_FIELD', { required: [['min_deposit']] });
    expect(checkRequiredField(deposit, promo([{}, {}], { min_deposit: 20 })).outcome).toBe(
      'no_breach',
    );
    expect(checkRequiredField(deposit, promo([{ min_deposit: 20 }, {}])).outcome).toBe('breach');
  });
});

describe('CONDITIONAL_FIELD', () => {
  const basis = rule('CONDITIONAL_FIELD', {
    if: 'wagering_requirement',
    then: ['wagering_applies_to'],
  });

  it('flags wagering stated without its basis', () => {
    expect(checkConditionalField(basis, promo([{ wagering_requirement: 35 }])).outcome).toBe(
      'breach',
    );
  });

  it('passes wagering stated with its basis, and a component with no wagering', () => {
    const p = promo([
      { wagering_requirement: 35, wagering_applies_to: 'bonus' },
      { spins_count: 5 },
    ]);
    expect(checkConditionalField(basis, p).outcome).toBe('no_breach');
  });

  it('reads each level on its own', () => {
    const p = promo([
      {
        levels: [
          { condition: 'deposit 20', wagering_requirement: 35, wagering_applies_to: 'bonus' },
          { condition: 'deposit 50', wagering_requirement: 30, wagering_applies_to: 'bonus' },
        ],
      },
    ]);
    expect(checkConditionalField(basis, p).outcome).toBe('no_breach');
  });

  describe('a promotion-level "if" with a component-level "then"', () => {
    const endsWithExpiry = rule('CONDITIONAL_FIELD', { if: 'ends_on', then: ['expiry_days'] });

    it('passes when a part of the offer states the "then" field', () => {
      const p = promo([{ expiry_days: 7 }, { spins_count: 50 }], { ends_on: '2026-12-31' });
      expect(checkConditionalField(endsWithExpiry, p).outcome).toBe('no_breach');
    });

    it('counts a "then" field set on a level of a part', () => {
      const p = promo(
        [
          {
            levels: [
              { condition: 'deposit 20', expiry_days: 7 },
              { condition: 'deposit 50', expiry_days: 14 },
            ],
          },
        ],
        { ends_on: '2026-12-31' },
      );
      expect(checkConditionalField(endsWithExpiry, p).outcome).toBe('no_breach');
    });

    it('flags it when no part and not the promotion states it', () => {
      const p = promo([{ spins_count: 50 }], { ends_on: '2026-12-31' });
      const r = checkConditionalField(endsWithExpiry, p);
      expect(r.outcome).toBe('breach');
      expect(r.outcome === 'breach' && r.detail).toContain('(promotion)');
    });

    it('does not count a part outside the rule verticals', () => {
      const casinoOnly = ruleOf({
        ...ACME_INT_001,
        template: 'CONDITIONAL_FIELD',
        verticals: ['casino'],
        value: { if: 'ends_on', then: ['expiry_days'] },
      }) as never;
      const p = promo([{ spins_count: 50 }, { vertical: 'sports', expiry_days: 7 }], {
        ends_on: '2026-12-31',
      });
      expect(checkConditionalField(casinoOnly, p).outcome).toBe('breach');
    });
  });

  it('does not apply to a promotion outside the rule verticals, even on a promotion field', () => {
    const sportsOnly = ruleOf({
      ...ACME_INT_001,
      template: 'CONDITIONAL_FIELD',
      verticals: ['sports'],
      value: { if: 'min_deposit', then: ['currency'] },
    }) as never;
    expect(checkConditionalField(sportsOnly, promo([{}], { min_deposit: 20 }))).toMatchObject({
      outcome: 'not_applicable',
      reason: 'verticals_out_of_scope',
    });
  });
});
