/**
 * PROHIBITED_PHRASE: `raw_text` matches a banned pattern in context. Patterns and their context
 * conditions are rule data; the result quotes the words that matched, verbatim.
 */
import type { Component, ParsedPromotion } from '@betpromo/domain';
import { componentStates, componentValue, componentsInScope, promotionValue } from './read.ts';
import type { RuleResult } from './result.ts';
import { breach, noBreach, notApplicable } from './result.ts';
import type { Condition, RuleOf } from './rule.ts';
import { compilePattern } from './rule.ts';

type Leaf = Condition['all'][number];

function leafHolds(leaf: Leaf, promotion: ParsedPromotion, component: Component): boolean {
  const own = promotionValue(promotion, leaf.field);
  if ('present' in leaf) return own !== undefined || componentStates(component, leaf.field);
  return own === leaf.equals || componentValue(component, leaf.field) === leaf.equals;
}

/** A condition holds when one component (with the promotion's own fields) meets every leaf. */
const holds = (c: Condition, promotion: ParsedPromotion, components: readonly Component[]) =>
  components.some((component) => c.all.every((leaf) => leafHolds(leaf, promotion, component)));

export function checkProhibitedPhrase(
  rule: RuleOf<'PROHIBITED_PHRASE'>,
  promotion: ParsedPromotion,
): RuleResult {
  const components = componentsInScope(rule, promotion);
  if (components.length === 0) return notApplicable(rule, 'verticals_out_of_scope');

  const { patterns, when_any: whenAny, unless_any: unlessAny } = rule.value;
  const matched = patterns
    .map((p) => compilePattern(p).exec(promotion.raw_text)?.[0])
    .find((m): m is string => m !== undefined);
  if (matched === undefined) return noBreach(rule);
  if (whenAny !== undefined && !whenAny.some((c) => holds(c, promotion, components))) {
    return noBreach(rule);
  }
  if (unlessAny !== undefined && unlessAny.some((c) => holds(c, promotion, components))) {
    return noBreach(rule);
  }
  return breach(rule, `The text says "${matched}".`, matched);
}
