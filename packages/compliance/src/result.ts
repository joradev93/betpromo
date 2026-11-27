/**
 * What a rule says about one promotion. "If it can't be cited, it can't be flagged" (decision 28):
 * a result is built only by the constructors below, and each takes the loaded rule and copies
 * its id and citation from it. No result can name a rule the ruleset does not hold.
 *
 * Not assessed is not the same as passed (decision 30): a rule that could not be checked says so,
 * with its reason, and is never reported as `no_breach`.
 */
import type { Rule, Template } from './rule.ts';

export type NotAssessedReason =
  /** A platform behaviour a public promotions page cannot reveal. */
  | 'not_observable'
  /** The promotion does not state what the rule checks. */
  | 'not_stated'
  /** Per component and per offer can disagree, and that question is unresolved. */
  | 'wagering_scope_unresolved'
  /** The wagering basis differs from the one the rule names, or is not stated. */
  | 'wagering_basis_unknown'
  /** A component's vertical has no regulated category in the jurisdiction's mapping. */
  | 'category_unmapped'
  /** A terms link is present but nobody checked whether it resolves. */
  | 'terms_not_checked'
  /** The linked terms' text is not available to judge. */
  | 'terms_text_unavailable'
  /** A judgement rule, and no model was supplied. */
  | 'no_model'
  /** The model said it cannot tell. */
  | 'model_cannot_tell'
  /** The model's answer failed, named another rule, or quoted words not in the text. */
  | 'model_answer_invalid';

export type NotApplicableReason =
  /** The promotion was observed before the rule started applying. */
  | 'before_effective_date'
  /** No part of the promotion is in the rule's verticals. */
  | 'verticals_out_of_scope'
  /** An exception rule whose base rule found no breach. */
  | 'exception_not_triggered';

export interface Citation {
  readonly document: string;
  readonly url: string;
  readonly effective_from?: string;
}

interface Cited {
  readonly rule_id: string;
  readonly jurisdiction: string;
  readonly template: Template;
  readonly severity: 'hard' | 'soft';
  readonly text: string;
  readonly citation: Citation;
}

export type RuleResult = Cited &
  (
    | { readonly outcome: 'breach'; readonly detail: string; readonly evidence?: string }
    | { readonly outcome: 'no_breach' }
    | {
        readonly outcome: 'not_assessed';
        readonly reason: NotAssessedReason;
        readonly detail: string;
      }
    | { readonly outcome: 'not_applicable'; readonly reason: NotApplicableReason }
  );

/** A flag: a breach of one cited rule. */
export type Flag = Extract<RuleResult, { readonly outcome: 'breach' }>;

function cite(rule: Rule): Cited {
  return {
    rule_id: rule.id,
    jurisdiction: rule.jurisdiction,
    template: rule.template,
    severity: rule.severity,
    text: rule.text,
    citation: {
      document: rule.document,
      url: rule.url,
      ...(rule.effective_from !== undefined && { effective_from: rule.effective_from }),
    },
  };
}

export const breach = (rule: Rule, detail: string, evidence?: string): RuleResult => ({
  ...cite(rule),
  outcome: 'breach',
  detail,
  ...(evidence !== undefined && { evidence }),
});

export const noBreach = (rule: Rule): RuleResult => ({ ...cite(rule), outcome: 'no_breach' });

export const notAssessed = (rule: Rule, reason: NotAssessedReason, detail: string): RuleResult => ({
  ...cite(rule),
  outcome: 'not_assessed',
  reason,
  detail,
});

export const notApplicable = (rule: Rule, reason: NotApplicableReason): RuleResult => ({
  ...cite(rule),
  outcome: 'not_applicable',
  reason,
});
