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
import { checkTermsReachable, draftTerms } from './terms.ts';
import { checkMaxWagering } from './wagering.ts';

/**
 * The version of the engine's check logic. Bump it whenever the same promotion under the same
 * rules would get another result (as the draft context did for the terms link, 2026-12-01), so a
 * stored result made by older logic counts as stale and is checked again.
 */
export const CHECK_LOGIC_VERSION = 2;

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
  /**
   * True for a promotion that is not published yet (a generated draft). It has no page, so rules
   * about the live page — the terms link — are not assessed; every other rule runs as usual.
   */
  readonly draft?: boolean;
}

/** What the synchronous mechanical check needs: no terms lookup, no model. */
export type MechanicalInput = Pick<
  CheckInput,
  'promotion' | 'observedOn' | 'jurisdictions' | 'ruleset'
>;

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

/**
 * The rules that need nothing from outside the promotion: mechanical, and neither a terms lookup
 * nor a model. They run synchronously.
 */
type Offline = Extract<
  Rule['template'],
  'MAX_WAGERING' | 'SINGLE_PRODUCT' | 'REQUIRED_FIELD' | 'CONDITIONAL_FIELD' | 'PROHIBITED_PHRASE'
>;

const isOffline = (rule: Rule): rule is Extract<Rule, { template: Offline }> =>
  kindOf(rule.template) === 'mechanical' && rule.template !== 'TERMS_REACHABLE';

function evaluateOffline(
  rule: Extract<Rule, { template: Offline }>,
  promotion: ParsedPromotion,
  ruleset: Ruleset,
): RuleResult {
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
  }
}

async function evaluate(
  rule: Rule,
  input: CheckInput,
  judge: JudgeFactory | undefined,
  prior: ReadonlyMap<string, RuleResult>,
): Promise<RuleResult> {
  const { promotion, ruleset, terms } = input;
  if (isOffline(rule)) return evaluateOffline(rule, promotion, ruleset);
  switch (rule.template) {
    case 'TERMS_REACHABLE':
      return input.draft === true ? draftTerms(rule) : checkTermsReachable(rule, promotion, terms);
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

/**
 * The rules in play: the active rules of the jurisdictions the operator holds, plus the
 * operator's own rules. Pending and superseded rules never run (gate G5).
 */
function rulesInPlay(input: MechanicalInput): { held: string[]; inPlay: Rule[] } {
  fieldSchema('date').parse(input.observedOn);
  const held = [...new Set(input.jurisdictions)].filter((j) => j !== INTERNAL);
  const inPlay = input.ruleset.rules.filter(
    (r) => r.status === 'active' && (r.jurisdiction === INTERNAL || held.includes(r.jurisdiction)),
  );
  return { held, inPlay };
}

const notYetInForce = (rule: Rule, observedOn: string): boolean =>
  rule.effective_from !== undefined && observedOn < rule.effective_from;

/**
 * The results of the rules in play that need nothing from outside the promotion (mechanical, no
 * terms lookup, no model), synchronously and exactly as `checkPromotion` gives them. For callers
 * that must check many times in a loop — the generator's repair step — without a fetch or a model.
 * It is a subset of a report, not a report: rules it does not run are absent, so its silence on
 * them is never a pass.
 */
export function checkMechanical(input: MechanicalInput): RuleResult[] {
  const { inPlay } = rulesInPlay(input);
  return inPlay
    .filter(isOffline)
    .map((rule) =>
      notYetInForce(rule, input.observedOn)
        ? notApplicable(rule, 'before_effective_date')
        : evaluateOffline(rule, input.promotion, input.ruleset),
    );
}

export async function checkPromotion(input: CheckInput): Promise<ComplianceReport> {
  const { ruleset } = input;
  const { held, inPlay } = rulesInPlay(input);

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
    results.set(
      rule.id,
      notYetInForce(rule, input.observedOn)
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
