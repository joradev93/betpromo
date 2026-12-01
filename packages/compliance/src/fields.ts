/**
 * REQUIRED_FIELD: named fields must be stated. CONDITIONAL_FIELD: if field A is stated, field B
 * must be too. Both read only what the promotion states (CLAUDE.md rule 2).
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { COMPONENT_FIELD_NAMES } from '@betpromo/domain';
import { componentStates, componentsInScope, partsOf, promotionValue, valueIn } from './read.ts';
import type { RuleResult } from './result.ts';
import { breach, noBreach, notApplicable } from './result.ts';
import type { RuleOf } from './rule.ts';
import { PROMOTION_FIELD_NAMES } from './rule.ts';

const isPromotionField = (f: string) => PROMOTION_FIELD_NAMES.includes(f);
const isComponentField = (f: string) =>
  f.startsWith('logic.') || (COMPONENT_FIELD_NAMES as readonly string[]).includes(f);

export function checkRequiredField(
  rule: RuleOf<'REQUIRED_FIELD'>,
  promotion: ParsedPromotion,
): RuleResult {
  const components = componentsInScope(rule, promotion);
  if (components.length === 0) return notApplicable(rule, 'verticals_out_of_scope');

  const missing: string[] = [];
  for (const group of rule.value.required) {
    const names = group.join(' or ');
    if (group.some((f) => isPromotionField(f) && promotionValue(promotion, f) !== undefined)) {
      continue;
    }
    const onComponents = group.filter(isComponentField);
    if (onComponents.length === 0) {
      missing.push(`${names} (promotion)`);
      continue;
    }
    components.forEach((c, i) => {
      if (!onComponents.some((f) => componentStates(c, f))) {
        missing.push(`${names} (component ${i + 1})`);
      }
    });
  }
  if (missing.length === 0) return noBreach(rule);
  return breach(rule, `Not stated: ${missing.join('; ')}.`);
}

export function checkConditionalField(
  rule: RuleOf<'CONDITIONAL_FIELD'>,
  promotion: ParsedPromotion,
): RuleResult {
  const components = componentsInScope(rule, promotion);
  if (components.length === 0) return notApplicable(rule, 'verticals_out_of_scope');
  const { if: when, then } = rule.value;
  const names = then.join(' or ');
  if (isPromotionField(when) && promotionValue(promotion, when) !== undefined) {
    // A promotion-level "if" is met by a "then" stated on the promotion or on any part of an
    // offer component in the rule's verticals (an end date with an expiry stated per part).
    const statedOnAPart = (f: string): boolean =>
      components.some((c) => partsOf(c).some((part) => valueIn(part, f) !== undefined));
    if (!then.some((f) => promotionValue(promotion, f) !== undefined || statedOnAPart(f))) {
      return breach(rule, `${when} is stated but ${names} is not (promotion).`);
    }
  }
  const missing: number[] = [];
  components.forEach((c, i) => {
    const parts = partsOf(c);
    const lacking = parts.some(
      (part) =>
        valueIn(part, when) !== undefined &&
        !then.some(
          (f) => valueIn(part, f) !== undefined || promotionValue(promotion, f) !== undefined,
        ),
    );
    if (lacking) missing.push(i + 1);
  });
  if (missing.length === 0) return noBreach(rule);
  return breach(rule, `${when} is stated but ${names} is not (component ${missing.join(', ')}).`);
}
