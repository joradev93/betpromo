/**
 * MAX_WAGERING: `component.wagering_requirement > limit`.
 *
 * Whether the limit applies per component or to the whole offer is unresolved
 * (docs/compliance-rules.md, open questions). While it is, both readings are evaluated, and when
 * they can disagree the result is not assessed — never the stricter reading (owner decision D3,
 * 2026-11-27).
 *
 * The offer reading is the whole offer's wagering: total wagering over total bonus value. The
 * engine does not value components, so it uses bounds only: the offer's multiplier lies between
 * the smallest and the largest multiplier of its parts.
 *
 * A part that states no wagering at all is unknown, not absent: it may carry any wagering in
 * linked terms, so it can neither make a pass nor be ignored when the whole offer is read.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { componentsInScope, partsOf } from './read.ts';
import type { RuleResult } from './result.ts';
import { breach, noBreach, notApplicable, notAssessed } from './result.ts';
import type { RuleOf } from './rule.ts';

type Reading = 'breach' | 'no_breach' | 'undetermined';

/**
 * A part's multiplier against the rule's basis: `known` (wager-free is 0), `other_basis` when it is
 * stated on a basis the rule does not name, `silent` when the part states nothing about wagering.
 */
type Part =
  | { readonly kind: 'known'; readonly multiplier: number }
  | { readonly kind: 'other_basis' }
  | { readonly kind: 'silent' };

function partOf(part: Readonly<Record<string, unknown>>, basis: string | undefined): Part {
  const multiplier = part['wagering_requirement'];
  const appliesTo = part['wagering_applies_to'];
  if (typeof multiplier === 'number') {
    if (basis !== undefined && appliesTo !== basis) return { kind: 'other_basis' };
    return { kind: 'known', multiplier };
  }
  if (part['is_wager_free'] === true || appliesTo === 'none') {
    return { kind: 'known', multiplier: 0 };
  }
  return { kind: 'silent' };
}

export function checkMaxWagering(
  rule: RuleOf<'MAX_WAGERING'>,
  promotion: ParsedPromotion,
): RuleResult {
  const components = componentsInScope(rule, promotion);
  if (components.length === 0) return notApplicable(rule, 'verticals_out_of_scope');

  const { max, basis, scope } = rule.value;
  // Each component's alternatives: its levels (the customer gets one of them), or itself.
  const alternatives = components.map((c) => partsOf(c).map((p) => partOf(p, basis)));
  const parts = alternatives.flat();
  if (parts.every((p) => p.kind === 'silent')) {
    return notAssessed(rule, 'not_stated', 'The promotion states no wagering requirement.');
  }

  const known = parts.flatMap((p) => (p.kind === 'known' ? [p.multiplier] : []));
  const isOver = (p: Part) => p.kind === 'known' && p.multiplier > max;
  const anyOver = parts.some(isOver);
  const allKnown = parts.every((p) => p.kind === 'known');

  const component: Reading = anyOver ? 'breach' : allKnown ? 'no_breach' : 'undetermined';
  // The whole offer breaches for some customer when one choice of alternatives is over the limit
  // in every component; it is within the limit when every part is known and none is over.
  const offer: Reading = alternatives.every((alts) => alts.some(isOver))
    ? 'breach'
    : allKnown && !anyOver
      ? 'no_breach'
      : 'undetermined';

  const reading =
    scope === 'component'
      ? component
      : scope === 'offer'
        ? offer
        : component === offer
          ? component
          : 'undetermined';

  if (reading === 'breach') {
    return breach(rule, `Wagering of ${Math.max(...known)}x exceeds the ${max}x limit.`);
  }
  if (reading === 'no_breach') return noBreach(rule);
  if (scope === undefined && component === 'breach') {
    return notAssessed(
      rule,
      'wagering_scope_unresolved',
      `A part exceeds ${max}x but the others do not, or do not say; per component and per offer can disagree, and which applies is unresolved.`,
    );
  }
  if (parts.some((p) => p.kind === 'other_basis')) {
    return notAssessed(
      rule,
      'wagering_basis_unknown',
      `The limit is ${max}x on the ${basis ?? 'stated'} basis; a part states its wagering on another basis or on none.`,
    );
  }
  const silent = alternatives.flatMap((alts, i) =>
    alts.some((p) => p.kind === 'silent') ? [i + 1] : [],
  );
  if (silent.length > 0) {
    return notAssessed(
      rule,
      'not_stated',
      `No wagering is stated for component ${silent.join(', ')}.`,
    );
  }
  return notAssessed(
    rule,
    'not_stated',
    `The whole offer's wagering needs each part's value; parts are at ${known.map((m) => `${m}x`).join(', ')} against ${max}x.`,
  );
}
