/**
 * TERMS_REACHABLE: `terms_url` is present and resolves. The engine never fetches (owner decision
 * D11): the caller may pass a lookup. Without one, a present link is not assessed.
 *
 * A draft (a generated promotion) has no page yet: its terms link appears only once it is
 * published, so the rule is not assessed for it — never a breach, never a pass (backlog design
 * 2026-12-01, item 12; CLAUDE.md rule 7).
 */
import type { ParsedPromotion } from '@betpromo/domain';
import type { RuleResult } from './result.ts';
import { breach, noBreach, notAssessed } from './result.ts';
import type { RuleOf } from './rule.ts';

/**
 * Whether a terms link resolves, and whether it can be read without logging in. `reachable: false`
 * is a finding (the link is broken) and gives a breach; a lookup that could not check the link —
 * a network error, a timeout — must throw instead, which gives "not assessed".
 */
export type TermsLookup = (
  url: string,
) => Promise<
  | { readonly reachable: true; readonly public: boolean; readonly text?: string }
  | { readonly reachable: false }
>;

export async function checkTermsReachable(
  rule: RuleOf<'TERMS_REACHABLE'>,
  promotion: ParsedPromotion,
  lookup?: TermsLookup,
): Promise<RuleResult> {
  const url = promotion.terms_url;
  if (url === undefined) return breach(rule, 'No terms link is stated.');
  if (lookup === undefined) {
    return notAssessed(rule, 'terms_not_checked', 'A terms link is stated; it was not opened.');
  }
  let answer: Awaited<ReturnType<TermsLookup>>;
  try {
    answer = await lookup(url);
  } catch {
    return notAssessed(rule, 'terms_not_checked', 'The terms link could not be checked.');
  }
  if (!answer.reachable) return breach(rule, `The terms link does not resolve: ${url}`);
  if (rule.value.public_required === true && !answer.public) {
    return breach(rule, 'The terms cannot be read without logging in.');
  }
  return noBreach(rule);
}

/** The result for a draft: not assessed until the promotion is published. */
export function draftTerms(rule: RuleOf<'TERMS_REACHABLE'>): RuleResult {
  return notAssessed(rule, 'not_published', 'The terms link appears after publishing.');
}
