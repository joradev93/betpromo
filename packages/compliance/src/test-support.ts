/** Test-only data and builders for the compliance unit tests. Not exported from the package. */
import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from './load.ts';
import type { Rule } from './rule.ts';

/** The operator's own rule from docs/compliance-rules.md, "The operator's own rules". */
export const ACME_INT_001 = {
  id: 'ACME-INT-001',
  jurisdiction: 'internal',
  template: 'MAX_WAGERING',
  value: { max: 35 },
  applies_to: 'any component with a wagering requirement',
  verticals: 'all',
  severity: 'hard',
  text: 'We never exceed 35x wagering.',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  verified_on: '2026-11-27',
  verified_by: 'the customer',
  status: 'active',
} as const;

/**
 * A valid ParsedPromotion. Components default to casino with no logic answers; every value
 * is validated by the S03 contract, so a test cannot build a promotion the parser could not.
 */
export function promo(
  components: readonly Record<string, unknown>[],
  extra: Record<string, unknown> = {},
): ParsedPromotion {
  return parsePromotion({
    name: 'Test offer',
    raw_text: 'Test offer\nDeposit and play. Terms apply.',
    components: components.map((c) => ({ vertical: 'casino', logic: {}, ...c })),
    ...extra,
  });
}

/**
 * Bundled regulatory rules switched on for a test: the shipped data stays pending (gate G5),
 * so tests that need a regulatory rule to run activate a copy.
 */
export function activated(ids?: readonly string[]): Record<string, unknown>[] {
  return bundledRegulatoryRules()
    .map((r) => r as Record<string, unknown>)
    .filter((r) => ids === undefined || ids.includes(r['id'] as string))
    .map((r) => ({
      ...r,
      status: 'active',
      verified_on: r['verified_on'] ?? '2026-11-27',
      verified_by: 'test',
    }));
}

/** One loaded rule: a bundled one activated, or a raw record. */
export function ruleOf(idOrRaw: string | Record<string, unknown>): Rule {
  const raw = typeof idOrRaw === 'string' ? activated([idOrRaw])[0] : idOrRaw;
  const internal = raw?.['jurisdiction'] === 'internal';
  const ruleset = loadRuleset({
    [internal ? 'internal' : 'regulatory']: [raw],
    categories: bundledCategoryMap(),
  });
  return ruleset.rules[0] as Rule;
}

/** The value, or a thrown error naming what was missing. */
export function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`test setup: ${what} is missing`);
  return value;
}
