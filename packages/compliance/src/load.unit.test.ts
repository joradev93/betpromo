import { VERTICALS } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from './load.ts';
import { kindOf } from './rule.ts';
import { ACME_INT_001 } from './test-support.ts';

const bundled = () =>
  loadRuleset({ regulatory: bundledRegulatoryRules(), categories: bundledCategoryMap() });

/** A bundled rule as raw data, changed by `patch`, for the loader's rejection tests. */
function rawRule(id: string, patch: Record<string, unknown>): Record<string, unknown> {
  const rule = bundledRegulatoryRules().find(
    (r) => (r as Record<string, unknown>)['id'] === id,
  ) as Record<string, unknown>;
  // A patch value of undefined removes the key, as if the data file left it out.
  return Object.fromEntries(
    Object.entries({ ...rule, ...patch }).filter(([, v]) => v !== undefined),
  );
}

const loadOne = (rule: Record<string, unknown>, where: 'regulatory' | 'internal' = 'regulatory') =>
  loadRuleset({ [where]: [rule], categories: bundledCategoryMap() });

describe('the bundled UKGC and MGA rules (docs/03-compliance-rules.html)', () => {
  it('loads every listed rule: 12 UKGC, 11 MGA, all pending until G5 sign-off', () => {
    const { rules } = bundled();
    expect(rules).toHaveLength(23);
    expect(rules.filter((r) => r.id.startsWith('UKGC-'))).toHaveLength(12);
    expect(rules.filter((r) => r.id.startsWith('MGA-'))).toHaveLength(11);
    expect(rules.every((r) => r.status === 'pending')).toBe(true);
  });

  it('has 11 mechanical, 8 judgement and 4 not observable rules, by template', () => {
    const { rules } = bundled();
    const count = (k: string) => rules.filter((r) => kindOf(r.template) === k).length;
    expect({
      mechanical: count('mechanical'),
      judgement: count('judgement'),
      not_observable: count('not_observable'),
    }).toEqual({ mechanical: 11, judgement: 8, not_observable: 4 });
    expect(
      rules
        .filter((r) => kindOf(r.template) === 'mechanical')
        .map((r) => r.id)
        .sort(),
    ).toEqual(
      [
        'UKGC-BON-001',
        'UKGC-BON-002',
        'UKGC-BON-006',
        'UKGC-ADV-001',
        'UKGC-ADV-002',
        'UKGC-ADV-003',
        'UKGC-ADV-004',
        'MGA-PPD-002',
        'MGA-CC-001',
        'MGA-CC-003',
        'MGA-CC-008',
      ].sort(),
    );
  });

  it('carries the UKGC 10x cap with its effective date and verification date', () => {
    const rule = bundled().byId('UKGC-BON-001');
    expect(rule).toMatchObject({
      template: 'MAX_WAGERING',
      value: { max: 10 },
      severity: 'hard',
      effective_from: '2026-01-19',
      verified_on: '2026-08-20',
      url: 'https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/online',
    });
  });

  it('copies the UKGC-BON-003 text from the spec word for word', () => {
    expect(bundled().byId('UKGC-BON-003')?.text).toBe(
      'Exception to 002: unrestricted bonus money the customer may freely allocate across any product is permitted. The operator must not steer or limit the choice.',
    );
  });

  it('never gives an MGA rule a wagering cap: MGA has none', () => {
    const mga = bundled().rules.filter((r) => r.jurisdiction === 'MGA');
    expect(mga.length).toBeGreaterThan(0);
    expect(mga.filter((r) => r.template === 'MAX_WAGERING')).toEqual([]);
    const hasMax = (v: unknown): boolean =>
      typeof v === 'object' &&
      v !== null &&
      Object.entries(v).some(([k, inner]) => k === 'max' || hasMax(inner));
    expect(mga.filter((r) => hasMax(r.value)).map((r) => r.id)).toEqual([]);
  });

  it('leaves poker and live casino unmapped and places every vertical exactly once', () => {
    const { categories } = bundled();
    const ukgc = categories['UKGC'];
    expect(ukgc?.unmapped).toEqual(expect.arrayContaining(['poker', 'live_casino']));
    for (const v of VERTICALS) {
      const mapped = ukgc?.map[v] !== undefined;
      const unmapped = ukgc?.unmapped.includes(v) === true;
      expect(mapped !== unmapped, `vertical ${v}`).toBe(true);
    }
  });
});

describe('loadRuleset rejects bad rule data, naming the rule', () => {
  it.each([
    ['an unknown template', rawRule('UKGC-BON-001', { template: 'MAX_FUN' })],
    ['MAX_WAGERING without max', rawRule('UKGC-BON-001', { value: {} })],
    ['a missing url', rawRule('UKGC-BON-001', { url: undefined })],
    ['a non-http url', rawRule('UKGC-BON-001', { url: 'ftp://example.com/x' })],
    ['a missing document', rawRule('UKGC-BON-001', { document: undefined })],
    [
      'an active rule without verified_on',
      rawRule('UKGC-BON-006', { status: 'active', verified_on: undefined }),
    ],
    [
      'an unknown field in REQUIRED_FIELD',
      rawRule('UKGC-ADV-001', { value: { required: [['wagering_requirment']] } }),
    ],
    ['an invalid regex pattern', rawRule('UKGC-ADV-003', { value: { patterns: ['risk[-free'] } })],
    [
      'a regulatory rule claiming to be internal',
      rawRule('UKGC-BON-001', { jurisdiction: 'internal' }),
    ],
  ])('rejects %s', (_label, rule) => {
    expect(() => loadOne(rule)).toThrow(String(rule['id']));
  });

  it('rejects an internal rule with another jurisdiction', () => {
    expect(() => loadOne({ ...ACME_INT_001, jurisdiction: 'UKGC' }, 'internal')).toThrow(
      'ACME-INT-001',
    );
  });

  it('rejects a duplicate id', () => {
    expect(() =>
      loadRuleset({
        internal: [ACME_INT_001, ACME_INT_001],
        categories: bundledCategoryMap(),
      }),
    ).toThrow(/ACME-INT-001.*duplicate|duplicate.*ACME-INT-001/);
  });

  it('rejects a SINGLE_PRODUCT rule whose jurisdiction has no category map', () => {
    expect(() =>
      loadOne(rawRule('UKGC-BON-002', { id: 'XX-BON-002', jurisdiction: 'XX' })),
    ).toThrow('XX-BON-002');
  });
});

describe('internal rules', () => {
  it('load with zero regulatory rules', () => {
    const ruleset = loadRuleset({ internal: [ACME_INT_001] });
    expect(ruleset.rules.map((r) => r.id)).toEqual(['ACME-INT-001']);
    expect(ruleset.byId('ACME-INT-001')?.value).toEqual({ max: 35 });
    expect(ruleset.byId('UKGC-BON-001')).toBeUndefined();
  });
});
