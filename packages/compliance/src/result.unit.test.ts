import { describe, expect, it } from 'vitest';
import { loadRuleset } from './load.ts';
import { breach, noBreach, notApplicable, notAssessed } from './result.ts';
import { ACME_INT_001, must } from './test-support.ts';

const rule = must(
  loadRuleset({
    internal: [{ ...ACME_INT_001, effective_from: '2026-02-01' }],
  }).byId('ACME-INT-001'),
  'ACME-INT-001',
);

const cited = {
  rule_id: 'ACME-INT-001',
  jurisdiction: 'internal',
  template: 'MAX_WAGERING',
  severity: 'hard',
  text: 'We never exceed 35x wagering.',
  citation: {
    document: 'Acme promotional policy v3',
    url: 'https://acme.example/policy',
    effective_from: '2026-02-01',
  },
};

describe('result constructors copy the rule id and citation from the loaded rule', () => {
  it('breach', () => {
    expect(breach(rule, '40x exceeds 35x', '40x')).toEqual({
      ...cited,
      outcome: 'breach',
      detail: '40x exceeds 35x',
      evidence: '40x',
    });
  });

  it('breach without evidence has no evidence key', () => {
    expect('evidence' in breach(rule, 'detail')).toBe(false);
  });

  it('no breach, not assessed, not applicable', () => {
    expect(noBreach(rule)).toEqual({ ...cited, outcome: 'no_breach' });
    expect(notAssessed(rule, 'not_stated', 'no wagering stated')).toEqual({
      ...cited,
      outcome: 'not_assessed',
      reason: 'not_stated',
      detail: 'no wagering stated',
    });
    expect(notApplicable(rule, 'before_effective_date')).toEqual({
      ...cited,
      outcome: 'not_applicable',
      reason: 'before_effective_date',
    });
  });

  it('a rule with no effective date gives a citation with no effective_from key', () => {
    const plain = must(loadRuleset({ internal: [ACME_INT_001] }).byId('ACME-INT-001'), 'rule');
    expect('effective_from' in noBreach(plain).citation).toBe(false);
  });

  it('an own rule without a policy document is cited by who added it and when, never an empty link', () => {
    const bare: Record<string, unknown> = { ...ACME_INT_001 };
    delete bare['document'];
    delete bare['url'];
    const own = must(loadRuleset({ internal: [bare] }).byId('ACME-INT-001'), 'rule');
    expect(noBreach(own).citation).toEqual({
      verified_by: 'the customer',
      verified_on: '2026-11-27',
    });
  });

  it('a rule with a document keeps its citation as it was: document and link only', () => {
    const plain = must(loadRuleset({ internal: [ACME_INT_001] }).byId('ACME-INT-001'), 'rule');
    expect(noBreach(plain).citation).toEqual({
      document: 'Acme promotional policy v3',
      url: 'https://acme.example/policy',
    });
  });
});
