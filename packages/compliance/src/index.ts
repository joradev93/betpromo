// The compliance engine (S06): cited rules as data, nine check templates, honest coverage.
export { CHECK_LOGIC_VERSION, checkMechanical, checkPromotion } from './engine.ts';
export type { CheckInput, ComplianceReport, Coverage, MechanicalInput } from './engine.ts';

export { complianceForSource } from './source.ts';
export type { PromotionSource } from './source.ts';

export { INTERNAL, bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from './load.ts';
export type { CategoryMap, JurisdictionCategories, Ruleset } from './load.ts';

export { TEMPLATES, compilePattern, kindOf, ruleSchema } from './rule.ts';
export type { Condition, Kind, Rule, RuleOf, Template } from './rule.ts';

export type {
  Citation,
  Flag,
  NotApplicableReason,
  NotAssessedReason,
  RuleResult,
} from './result.ts';

export { modelJudge } from './judge.ts';
export type { Judge, JudgeAnswer, JudgeFactory, JudgeModelClient, JudgeRequest } from './judge.ts';

export type { TermsLookup } from './terms.ts';

export { rulesetVersion } from './version.ts';
