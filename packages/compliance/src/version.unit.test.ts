import { describe, expect, it } from 'vitest';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from './load.ts';
import { rulesetVersion } from './version.ts';

const categories = bundledCategoryMap();
const rules = bundledRegulatoryRules();

describe('rulesetVersion', () => {
  it('is a SHA-256 hex digest', () => {
    expect(rulesetVersion(loadRuleset({ regulatory: rules, categories }))).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });

  it('is equal for the same rules in a different order', () => {
    const a = loadRuleset({ regulatory: rules, categories });
    const b = loadRuleset({ regulatory: [...rules].reverse(), categories });
    expect(rulesetVersion(b)).toBe(rulesetVersion(a));
  });

  it('differs when the status of one rule changes', () => {
    const changed = rules.map((r, i) => (i === 0 ? { ...(r as object), status: 'active' } : r));
    const base = rulesetVersion(loadRuleset({ regulatory: rules, categories }));
    const next = rulesetVersion(
      loadRuleset({
        regulatory: changed.map((r) => ({
          ...(r as object),
          verified_on: '2026-11-27',
          verified_by: 'test',
        })),
        categories,
      }),
    );
    expect(next).not.toBe(base);
  });

  it('differs when the category map changes', () => {
    const base = rulesetVersion(loadRuleset({ regulatory: rules, categories }));
    const edited = structuredClone(categories) as Record<string, { categories: string[] }>;
    edited['UKGC']?.categories.push('extra category');
    expect(rulesetVersion(loadRuleset({ regulatory: rules, categories: edited }))).not.toBe(base);
  });
});
