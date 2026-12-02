/** The honesty check: rule ids in model text that are not in the active ruleset (Task 5, S10g). */
import { describe, expect, it } from 'vitest';
import { unknownRuleIds } from './honesty.ts';

const known: ReadonlySet<string> = new Set(['UKGC-BON-001']);

describe('unknownRuleIds', () => {
  it('reports a rule id that is not in the ruleset', () => {
    expect(unknownRuleIds('breaks OWN-031 and UKGC-BON-001', known)).toEqual(['OWN-031']);
  });

  it('reports nothing when every id is known', () => {
    expect(unknownRuleIds('this follows UKGC-BON-001', known)).toEqual([]);
  });

  it('ignores text that only looks like a code with two digits', () => {
    expect(unknownRuleIds('COVID-19 is not a rule id', known)).toEqual([]);
  });

  it('reports a repeated unknown id once, in order of first appearance', () => {
    expect(unknownRuleIds('OWN-007, then MGA-PPD-002, then OWN-007 again', known)).toEqual([
      'OWN-007',
      'MGA-PPD-002',
    ]);
  });

  it('does not treat a money amount such as GBP-500 as a rule id', () => {
    expect(unknownRuleIds('a GBP-500 bonus', known)).toEqual([]);
  });

  it('does not treat a currency amount such as EUR-100 as a rule id', () => {
    expect(unknownRuleIds('EUR-100 free', known)).toEqual([]);
  });

  it('reports an own-rule id OWN-031 that is not known', () => {
    expect(unknownRuleIds('OWN-031', known)).toEqual(['OWN-031']);
  });

  it('reports an own-rule id with four digits, OWN-1000, in full', () => {
    expect(unknownRuleIds('breaks OWN-1000', known)).toEqual(['OWN-1000']);
  });

  it('accepts a known own-rule id with four digits, OWN-1000', () => {
    expect(unknownRuleIds('breaks OWN-1000', new Set(['OWN-1000']))).toEqual([]);
  });

  it('accepts a known two-segment id MGA-PPD-002', () => {
    expect(unknownRuleIds('MGA-PPD-002', new Set(['MGA-PPD-002']))).toEqual([]);
  });

  it('reports an unknown two-segment id UKGC-BON-001 when it is not in the ruleset', () => {
    expect(unknownRuleIds('UKGC-BON-001', new Set<string>())).toEqual(['UKGC-BON-001']);
  });

  it('can be called twice in a row with the same result (no shared regex state)', () => {
    const text = 'OWN-031 and OWN-031';
    expect(unknownRuleIds(text, known)).toEqual(['OWN-031']);
    expect(unknownRuleIds(text, known)).toEqual(['OWN-031']);
  });
});
