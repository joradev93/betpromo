import { describe, expect, it } from 'vitest';
import { defaultRuleText } from './default-text.ts';
import type { RuleForm } from './kinds.ts';

const common = {
  text: '',
  products: 'all',
  severity: 'hard',
  document: '',
  url: '',
} as const;

const maxWagering = (
  max: string,
  basis: '' | 'bonus' | 'deposit_and_bonus' | 'winnings' = '',
  scope: '' | 'component' | 'offer' = '',
): RuleForm => ({ ...common, kind: 'max_wagering', max, basis, scope });

describe('defaultRuleText (item 4: the rule in your words, prefilled)', () => {
  it('maximum wagering: the limit, then the basis and the scope only when set', () => {
    expect(defaultRuleText(maxWagering('35'))).toBe('Wagering must not exceed 35x.');
    expect(defaultRuleText(maxWagering('35x'))).toBe('Wagering must not exceed 35x.');
    expect(defaultRuleText(maxWagering('12.5', 'bonus'))).toBe(
      'Wagering must not exceed 12.5x the bonus.',
    );
    expect(defaultRuleText(maxWagering('35', 'deposit_and_bonus', 'component'))).toBe(
      'Wagering must not exceed 35x deposit and bonus on each part of the offer.',
    );
    expect(defaultRuleText(maxWagering('35', 'winnings', 'offer'))).toBe(
      'Wagering must not exceed 35x winnings on the whole offer.',
    );
    expect(defaultRuleText(maxWagering('35', '', 'offer'))).toBe(
      'Wagering must not exceed 35x on the whole offer.',
    );
  });

  it('terms must state: the chosen items by their plain names', () => {
    expect(
      defaultRuleText({
        ...common,
        kind: 'required_field',
        fields: ['min_deposit', 'wagering_requirement', 'expiry_days'],
      }),
    ).toBe('The terms must state: minimum deposit, wagering requirement, days to use it.');
  });

  it('words we never use: the phrases as typed, without blanks or repeats', () => {
    expect(
      defaultRuleText({
        ...common,
        kind: 'prohibited_phrase',
        phrases: [' risk-free ', '', 'guaranteed', 'Risk-free'],
      }),
    ).toBe('We never use: risk-free, guaranteed.');
  });

  it('if one thing is stated: one item, or any one of several', () => {
    const conditional = (then: readonly string[]): RuleForm => ({
      ...common,
      kind: 'conditional_field',
      if: 'spins_count',
      then,
    });
    expect(defaultRuleText(conditional(['wagering_requirement']))).toBe(
      'If the terms state free spins, they must also state: wagering requirement.',
    );
    expect(defaultRuleText(conditional(['wagering_requirement', 'expiry_days']))).toBe(
      'If the terms state free spins, they must also state at least one of: wagering requirement, days to use it.',
    );
  });

  it('terms link must be present', () => {
    expect(defaultRuleText({ ...common, kind: 'terms_reachable' })).toBe(
      'Every promotion must have a terms link.',
    );
  });

  it('is empty while the values are not enough for a sentence', () => {
    expect(defaultRuleText(maxWagering(''))).toBe('');
    expect(defaultRuleText(maxWagering('0'))).toBe('');
    expect(defaultRuleText({ ...common, kind: 'required_field', fields: [] })).toBe('');
    expect(defaultRuleText({ ...common, kind: 'prohibited_phrase', phrases: [' ', ''] })).toBe('');
    expect(
      defaultRuleText({ ...common, kind: 'conditional_field', if: '', then: ['expiry_days'] }),
    ).toBe('');
    expect(
      defaultRuleText({ ...common, kind: 'conditional_field', if: 'spins_count', then: [] }),
    ).toBe('');
  });

  it('never uses a field key or a template name', () => {
    const text = defaultRuleText({
      ...common,
      kind: 'required_field',
      fields: ['wagering_applies_to', 'max_win'],
    });
    expect(text).not.toMatch(/_|REQUIRED_FIELD/);
  });
});
