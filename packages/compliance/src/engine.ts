/**
 * The compliance engine: one ParsedPromotion against the operator's rules.
 *
 * It does not know whose promotion it is given (docs/decisions.md, "Compliance scope"): callers
 * pass only the operator's own promotions (see source.ts). Rules in play are the active rules of
 * the jurisdictions the operator holds, plus the operator's own rules. Pending and superseded
 * rules never run (gate G5); coverage says what was not covered and why, so silence never reads
 * as approval (decision 30).
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { fieldSchema } from '@betpromo/domain';
import { checkSingleProduct } from './categories.ts';
import { checkConditionalField, checkRequiredField } from './fields.ts';
import type { Judge, JudgeFactory } from './judge.ts';
import { checkJudgement } from './judge.ts';
import type { Ruleset } from './load.ts';
import { INTERNAL } from './load.ts';
import { checkProhibitedPhrase } from './phrase.ts';
import type { RuleResult } from './result.ts';
import { notApplicable, notAssessed } from './result.ts';
import type { Rule } from './rule.ts';
import { kindOf } from './rule.ts';
import type { TermsLookup } from './terms.ts';
import { checkTermsReachable } from './terms.ts';
import { checkMaxWagering } from './wagering.ts';

export interface CheckInput {
  readonly promotion: ParsedPromotion;
  /** The day the promotion was read or generated (YYYY-MM-DD); rules not yet in force skip it. */
  readonly observedOn: string;
  /** The licences the operator holds, e.g. ["UKGC", "Curacao"]. */
  readonly jurisdictions: readonly string[];
  readonly ruleset: Ruleset;
  readonly terms?: TermsLookup;
  /** Called at most once, and only when a judgement rule reaches the model. */
  readonly judge?: JudgeFactory;
}

export interface Coverage {
  readonly jurisdiction: string;
  readonly status: 'covered' | 'partial' | 'not_covered';
  readonly active_rules: number;
  readonly pending_rules: number;
  readonly reason?: 'no_ruleset' | 'rules_pending_review';
}

export interface ComplianceReport {
  readonly results: readonly RuleResult[];
  readonly coverage: readonly Coverage[];
}

function coverageOf(jurisdiction: string, rules: readonly Rule[]): Coverage {
  const own = rules.filter((r) => r.jurisdiction === jurisdiction);
  const active = own.filter((r) => r.status === 'active').length;
  const pending = own.filter((r) => r.status === 'pending').length;
  const counts = { active_rules: active, pending_rules: pending };
  if (active === 0 && pending === 0) {
    return { jurisdiction, status: 'not_covered', ...counts, reason: 'no_ruleset' };
  }
  if (active === 0) {
    return { jurisdiction, status: 'not_covered', ...counts, reason: 'rules_pending_review' };
  }
  if (pending > 0) {
    return { jurisdiction, status: 'partial', ...counts, reason: 'rules_pending_review' };
  }
  return { jurisdiction, status: 'covered', ...counts };
}

async function evaluate(
  rule: Rule,
  input: CheckInput,
  judge: JudgeFactory | undefined,
  prior: ReadonlyMap<string, RuleResult>,
): Promise<RuleResult> {
  const { promotion, ruleset, terms } = input;
  switch (rule.template) {
    case 'MAX_WAGERING':
      return checkMaxWagering(rule, promotion);
    case 'SINGLE_PRODUCT':
      return checkSingleProduct(rule, promotion, ruleset.categories);
    case 'REQUIRED_FIELD':
      return checkRequiredField(rule, promotion);
    case 'CONDITIONAL_FIELD':
      return checkConditionalField(rule, promotion);
    case 'PROHIBITED_PHRASE':
      return checkProhibitedPhrase(rule, promotion);
    case 'TERMS_REACHABLE':
      return checkTermsReachable(rule, promotion, terms);
    case 'COPY_JUDGEMENT':
    case 'TERMS_JUDGEMENT':
      return checkJudgement(rule, promotion, {
        prior,
        ...(judge !== undefined && { judge }),
        ...(terms !== undefined && { terms }),
      });
    case 'PLATFORM_BEHAVIOUR':
      return notAssessed(
        rule,
        'not_observable',
        'This rule is about platform behaviour a public promotions page cannot show.',
      );
  }
}

export async function checkPromotion(input: CheckInput): Promise<ComplianceReport> {
  fieldSchema('date').parse(input.observedOn);
  const { ruleset } = input;
  const held = [...new Set(input.jurisdictions)].filter((j) => j !== INTERNAL);
  const inPlay = ruleset.rules.filter(
    (r) => r.status === 'active' && (r.jurisdiction === INTERNAL || held.includes(r.jurisdiction)),
  );

  // The model client is built at most once per promotion. A failed build is remembered too, so
  // it is not retried for every judgement rule.
  let built: { readonly judge: Judge } | { readonly error: unknown } | undefined;
  const factory = input.judge;
  const judge =
    factory === undefined
      ? undefined
      : (): Judge => {
          if (built === undefined) {
            try {
              built = { judge: factory() };
            } catch (error) {
              built = { error };
            }
          }
          if ('error' in built) throw built.error;
          return built.judge;
        };

  // Judgement rules run last, so an exception rule sees the result of the rule it qualifies.
  const results = new Map<string, RuleResult>();
  const order = [
    ...inPlay.filter((r) => kindOf(r.template) !== 'judgement'),
    ...inPlay.filter((r) => kindOf(r.template) === 'judgement'),
  ];
  for (const rule of order) {
    const notYet = rule.effective_from !== undefined && input.observedOn < rule.effective_from;
    results.set(
      rule.id,
      notYet
        ? notApplicable(rule, 'before_effective_date')
        : await evaluate(rule, input, judge, results),
    );
  }

  const coverage = held.map((j) => coverageOf(j, ruleset.rules));
  if (ruleset.rules.some((r) => r.jurisdiction === INTERNAL && r.status !== 'superseded')) {
    coverage.push(coverageOf(INTERNAL, ruleset.rules));
  }
  return {
    results: inPlay.flatMap((r) => results.get(r.id) ?? []),
    coverage,
  };
}
