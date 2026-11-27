/**
 * SINGLE_PRODUCT: the distinct regulated categories across a promotion's components must not
 * exceed the limit (UKGC SRCP 5.1.1(3b)). Which vertical is which category is data
 * (rules/categories.json). A vertical with no mapping is never guessed (owner decision D4):
 * when the mapped categories alone already exceed the limit it is a breach; when even counting
 * each unmapped vertical as its own category stays within the limit it is a pass; otherwise an
 * unmapped vertical leaves the rule not assessed.
 */
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import type { CategoryMap } from './load.ts';
import { componentsInScope } from './read.ts';
import type { RuleResult } from './result.ts';
import { breach, noBreach, notApplicable, notAssessed } from './result.ts';
import type { RuleOf } from './rule.ts';

export function checkSingleProduct(
  rule: RuleOf<'SINGLE_PRODUCT'>,
  promotion: ParsedPromotion,
  categories: CategoryMap,
): RuleResult {
  const components = componentsInScope(rule, promotion);
  if (components.length === 0) return notApplicable(rule, 'verticals_out_of_scope');
  const table = categories[rule.jurisdiction];
  // The loader refuses a SINGLE_PRODUCT rule without a category map; this guards the type only.
  if (table === undefined) throw new Error(`no category map for ${rule.jurisdiction}`);

  const verticals = [...new Set(components.map((c) => c.vertical))];
  const mapped = new Set(verticals.flatMap((v) => table.map[v] ?? []));
  const unmapped = verticals.filter((v: Vertical) => table.map[v] === undefined);
  const { max_categories: limit } = rule.value;

  if (mapped.size > limit) {
    const named = table.categories.filter((c) => mapped.has(c));
    return breach(
      rule,
      `The promotion spans ${named.length} product categories (${named.join(' and ')}); the limit is ${limit}.`,
    );
  }
  // One vertical falls in at most one category, so a known upper bound within the limit is a
  // certain pass; only `multi`, which can span several, stays unknown.
  if (!unmapped.includes('multi') && mapped.size + unmapped.length <= limit) {
    return noBreach(rule);
  }
  if (unmapped.length > 0) {
    return notAssessed(
      rule,
      'category_unmapped',
      `No ${rule.jurisdiction} product category is set for ${unmapped.join(', ')}.`,
    );
  }
  return noBreach(rule);
}
