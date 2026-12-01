import { describe, expect, it } from 'vitest';
import { INTERNAL, bundledRegulatoryRules } from './load.ts';
import { ruleSchema } from './rule.ts';
import { ACME_INT_001 } from './test-support.ts';

/** `rule` without the named keys, as if the record left them out. */
function without(rule: Record<string, unknown>, ...keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(rule).filter(([k]) => !keys.includes(k)));
}

const ukgc = (): Record<string, unknown> => {
  const rule = bundledRegulatoryRules().find(
    (r) => (r as Record<string, unknown>)['id'] === 'UKGC-BON-001',
  );
  if (rule === undefined) throw new Error('UKGC-BON-001 is not bundled');
  return rule as Record<string, unknown>;
};

describe('the citation of a rule (owner decision 2026-12-01, own rules without a document)', () => {
  it('uses the same jurisdiction name as the loader', () => {
    expect(ACME_INT_001.jurisdiction).toBe(INTERNAL);
  });

  it('accepts an own rule with no policy document and no link', () => {
    const parsed = ruleSchema.safeParse(without(ACME_INT_001, 'document', 'url'));
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty('document');
    expect(parsed.data).not.toHaveProperty('url');
  });

  it('accepts an own rule with a link and no document name', () => {
    expect(ruleSchema.safeParse(without(ACME_INT_001, 'document')).success).toBe(true);
  });

  it('still refuses an own rule whose link is not a web address', () => {
    expect(ruleSchema.safeParse({ ...ACME_INT_001, url: 'acme.example/policy' }).success).toBe(
      false,
    );
  });

  it('refuses a regulatory rule without its document or its link', () => {
    for (const keys of [['document'], ['url'], ['document', 'url']]) {
      const parsed = ruleSchema.safeParse(without(ukgc(), ...keys));
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues.map((i) => i.path.join('.')).sort()).toEqual([...keys].sort());
    }
  });

  it('refuses an empty document name, for an own rule too', () => {
    expect(ruleSchema.safeParse({ ...ACME_INT_001, document: '' }).success).toBe(false);
  });

  it('parses every bundled regulatory rule', () => {
    for (const rule of bundledRegulatoryRules()) {
      expect(ruleSchema.safeParse(rule).success).toBe(true);
    }
  });
});
