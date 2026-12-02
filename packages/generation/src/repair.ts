/**
 * Generation obeys the operator's business limits and rule set (backlog design 2026-12-01, items 1
 * and 2). Order of strength: the stance value first, then the generation limits, then the rules —
 * a compliance rule is stronger than a business wish.
 *
 * Limits: each one is optional; it lowers (or, for the lowest wagering, raises) a value the stance
 * set, and never adds a value no competitor states. Limits never flag anything.
 *
 * Rules, "generate, check, repair": the draft is checked with the same engine the compliance check
 * uses (`checkMechanical`: mechanical rules only, offline, no fetch, no model), and each breach of a
 * template with a fixed repair is repaired, then checked again — at most `MAX_REPAIR_ROUNDS` times.
 * Whatever still breaks a rule is left for the compliance check to flag. Every change, and every
 * change the generator could not make, carries a reason naming the rule: a value that only looks
 * compliant because the generator copied the rule's number without saying so is a failure.
 *
 * | Template          | Repair                                                                 |
 * |-------------------|------------------------------------------------------------------------|
 * | MAX_WAGERING      | lower the multiplier to the maximum, on the parts in the rule's scope  |
 * | PROHIBITED_PHRASE | take the words out of the generated name and terms text                |
 * | REQUIRED_FIELD    | fill the missing field from competitor values of the same line         |
 * | CONDITIONAL_FIELD | as REQUIRED_FIELD, for a "then" field of a part that states the "if"   |
 *
 * TERMS_REACHABLE, judgement and platform rules are never repaired.
 */
import { fieldLabel, valueText } from '@betpromo/alert/format';
import type { Rule, RuleResult } from '@betpromo/compliance';
import { INTERNAL, checkMechanical, compilePattern } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import { parsedPromotionInputSchema } from '@betpromo/domain';
import type { Draft, DraftComponent } from './render.ts';
import { finalize } from './render.ts';
import type {
  At,
  ComplianceContext,
  GenerationLimits,
  LimitKey,
  Reason,
  RepairedTemplate,
  SourceValue,
} from './types.ts';

/** Repair, check, repair, check: whatever still breaks a rule after that is left for the check. */
export const MAX_REPAIR_ROUNDS = 2;

/** Plain words for each limit, as the settings form names it. */
export const LIMIT_LABEL: Readonly<Record<LimitKey, string>> = {
  min_wagering: 'lowest wagering',
  max_wagering: 'highest wagering',
  max_bonus: 'highest bonus amount',
  max_match_percent: 'highest match percent',
  max_free_spins: 'highest free spins',
};

/** The component fields each limit applies to. */
const LIMITED_FIELDS: Readonly<Record<LimitKey, readonly string[]>> = {
  min_wagering: ['wagering_requirement'],
  max_wagering: ['wagering_requirement'],
  max_bonus: ['max_bonus', 'bonus_value'],
  max_match_percent: ['match_percent'],
  max_free_spins: ['spins_count'],
};

const PROMOTION_FIELDS: ReadonlySet<string> = new Set(
  Object.keys(parsedPromotionInputSchema.shape).filter((k) => k !== 'components'),
);
const isPromotionField = (field: string): boolean => PROMOTION_FIELDS.has(field);

/** A generated value: the competitor values it came from and how it was chosen. */
export interface Fill {
  readonly value: unknown;
  readonly sources: readonly SourceValue[];
  /** How it was chosen, e.g. "the median competitor value" (no trailing full stop). */
  readonly how: string;
}

/**
 * The generator's value for one field from competitor values of the draft's line, by the stance
 * rule (or the most common stated choice): `none` when no competitor states it, `cannot` when the
 * field is not one the generator drafts from competitor values (free text, a link, a date).
 */
export type Filler = (at: At, field: string) => Fill | 'none' | 'cannot';

/** No competitor at all (a starter lineup): nothing can be filled. */
export const NO_FILL: Filler = () => 'none';

const describe = (field: string, value: unknown, currency: string | undefined): string =>
  `${fieldLabel(field)} ${valueText(field, value, currency)}`;

const currencyOf = (draft: Draft): string | undefined =>
  typeof draft['currency'] === 'string' ? draft['currency'] : undefined;

type Levels = readonly Readonly<Record<string, unknown>>[];

const levelsOf = (draft: Draft, at: At): Levels =>
  at === 'promotion' ? [] : ((draft.components[at]?.['levels'] as Levels | undefined) ?? []);

/** The level indexes of a component, or none: each is a place a level value can sit. */
const levelIndexes = (draft: Draft, at: At): number[] => levelsOf(draft, at).map((_, i) => i);

function valueAt(draft: Draft, at: At, field: string, level?: number): unknown {
  if (at === 'promotion') return draft[field];
  const component = draft.components[at];
  if (component === undefined) return undefined;
  if (level !== undefined) return levelsOf(draft, at)[level]?.[field];
  if (field.startsWith('logic.')) {
    return (component.logic as Readonly<Record<string, unknown>>)[field.slice('logic.'.length)];
  }
  return component[field];
}

/** A value of one part: the level's own when it states it, else the component's. */
const partValue = (draft: Draft, at: At, field: string, level?: number): unknown =>
  (level === undefined ? undefined : valueAt(draft, at, field, level)) ?? valueAt(draft, at, field);

function withValue(draft: Draft, at: At, field: string, value: unknown, level?: number): Draft {
  if (at === 'promotion') return { ...draft, [field]: value };
  return {
    ...draft,
    components: draft.components.map((c, i) => {
      if (i !== at) return c;
      if (level === undefined) return { ...c, [field]: value } as DraftComponent;
      const levels = levelsOf(draft, at).map((l, j) =>
        j === level ? { ...l, [field]: value } : l,
      );
      return { ...c, levels } as DraftComponent;
    }),
  };
}

/** The same place: component (or promotion), level and field. */
const samePlace = (r: Reason, at: At, field: string, level: number | undefined): boolean =>
  r.at === at && r.field === field && r.level === level;

/** The reasons with the one for (at, level, field) replaced in place, or the new one added. */
function replaceReason(reasons: readonly Reason[], next: Reason): Reason[] {
  const i = reasons.findIndex((r) => samePlace(r, next.at, next.field, next.level));
  if (i === -1) return [...reasons, next];
  return reasons.map((r, j) => (j === i ? next : r));
}

const reasonAt = (
  reasons: readonly Reason[],
  at: At,
  field: string,
  level?: number,
): Reason | undefined => reasons.find((r) => samePlace(r, at, field, level));

/** "Level 2 (Second deposit): " before a level value's reason, or nothing. */
function levelHead(draft: Draft, at: At, level: number | undefined): string {
  if (level === undefined) return '';
  const condition = levelsOf(draft, at)[level]?.['condition'];
  return `Level ${String(level + 1)}${typeof condition === 'string' ? ` (${condition})` : ''}: `;
}

/** The places of a component a value can sit: the component itself, then each of its levels. */
const placesOf = (draft: Draft, at: At): (number | undefined)[] => [
  undefined,
  ...levelIndexes(draft, at),
];

/** What the value was before, in words: what a reason further down the chain set it to. */
function beforeClause(previous: Reason | undefined, field: string, currency?: string): string {
  if (previous === undefined) return '';
  const shown = (v: unknown) => valueText(field, v, currency);
  if (previous.kind === 'limit' && previous.applied) {
    const word = previous.limit === 'min_wagering' ? 'at least' : 'at most';
    return ` (your generation limit asked for ${word} ${shown(previous.value)}; a rule is stronger than a limit)`;
  }
  if (previous.kind === 'value') return ` (from competitors it would be ${shown(previous.value)})`;
  return '';
}

// ---------------------------------------------------------------------------------------------
// Limits

function limitFor(
  key: LimitKey,
  limits: GenerationLimits,
): { readonly bound: number; readonly raise: boolean; readonly currency?: string } | undefined {
  switch (key) {
    case 'min_wagering':
      return limits.min_wagering === undefined
        ? undefined
        : { bound: limits.min_wagering, raise: true };
    case 'max_wagering':
      return limits.max_wagering === undefined
        ? undefined
        : { bound: limits.max_wagering, raise: false };
    case 'max_bonus':
      return limits.max_bonus === undefined
        ? undefined
        : { bound: limits.max_bonus.amount, raise: false, currency: limits.max_bonus.currency };
    case 'max_match_percent':
      return limits.max_match_percent === undefined
        ? undefined
        : { bound: limits.max_match_percent, raise: false };
    case 'max_free_spins':
      return limits.max_free_spins === undefined
        ? undefined
        : { bound: limits.max_free_spins, raise: false };
  }
}

const LIMIT_ORDER: readonly LimitKey[] = [
  'min_wagering',
  'max_wagering',
  'max_bonus',
  'max_match_percent',
  'max_free_spins',
];

/**
 * The draft with the operator's generation limits applied to the values the stance set. A value
 * within every limit keeps its reason; a changed one gets a `limit` reason with the stance reason
 * behind it. An amount limit in a currency the draft does not use is not applied, and said so.
 */
export function applyLimits(
  draft: Draft,
  reasons: readonly Reason[],
  limits: GenerationLimits,
): { readonly draft: Draft; readonly reasons: Reason[] } {
  let out = draft;
  let rs = [...reasons];
  const currency = currencyOf(draft);
  for (const key of LIMIT_ORDER) {
    const limit = limitFor(key, limits);
    if (limit === undefined) continue;
    for (const [at] of draft.components.entries()) {
      for (const level of placesOf(draft, at))
        for (const field of LIMITED_FIELDS[key]) {
          const before = valueAt(out, at, field, level);
          if (typeof before !== 'number') continue;
          const previous = reasonAt(rs, at, field, level);
          const label = LIMIT_LABEL[key];
          const head = levelHead(out, at, level);
          const where = level === undefined ? {} : { level };
          if (limit.currency !== undefined && limit.currency !== currency) {
            if (before <= limit.bound) continue;
            rs = replaceReason(rs, {
              kind: 'limit',
              at,
              ...where,
              field,
              limit: key,
              applied: false,
              before,
              value: before,
              ...(previous === undefined ? {} : { previous }),
              text: `${head}${describe(field, before, currency)}: your generation limit (${label}, ${valueText(field, limit.bound, limit.currency)}) is in ${limit.currency} and this draft is ${currency === undefined ? 'in no currency' : `in ${currency}`}, so it was not applied.`,
            });
            continue;
          }
          const outside = limit.raise ? before < limit.bound : before > limit.bound;
          if (!outside) continue;
          const after = limit.bound;
          out = withValue(out, at, field, after, level);
          rs = replaceReason(rs, {
            kind: 'limit',
            at,
            ...where,
            field,
            limit: key,
            applied: true,
            before,
            value: after,
            ...(previous === undefined ? {} : { previous }),
            text: `${head}${describe(field, after, currency)}: ${limit.raise ? 'raised' : 'lowered'} to ${valueText(field, after, currency)} by your generation limit (${label}); from competitors it would be ${valueText(field, before, currency)}.`,
          });
        }
    }
  }
  return { draft: out, reasons: rs };
}

// ---------------------------------------------------------------------------------------------
// Rules

/** "your rule OWN-003" for the operator's own rule, "the UKGC rule UKGC-BON-001" otherwise. */
export function ruleName(rule: Pick<Rule, 'id' | 'jurisdiction'>): string {
  return rule.jurisdiction === INTERNAL
    ? `your rule ${rule.id}`
    : `the ${rule.jurisdiction} rule ${rule.id}`;
}

const REPAIRED: ReadonlySet<string> = new Set<RepairedTemplate>([
  'MAX_WAGERING',
  'PROHIBITED_PHRASE',
  'REQUIRED_FIELD',
  'CONDITIONAL_FIELD',
]);

interface State {
  readonly draft: Draft;
  readonly reasons: Reason[];
  /** Words taken out of the generated text (PROHIBITED_PHRASE). */
  readonly remove: readonly string[];
}

/** Indexes of the draft components a rule covers (its verticals). */
const inScope = (rule: Rule, draft: Draft): number[] =>
  draft.components.flatMap((c, i) =>
    rule.verticals === 'all' || rule.verticals.includes(c.vertical) ? [i] : [],
  );

const stated = (draft: Draft, at: At, field: string): boolean =>
  valueAt(draft, at, field) !== undefined;

/** "a or b", with each field's label. */
const labels = (fields: readonly string[]): string => fields.map(fieldLabel).join(' or ');

function lowerWagering(state: State, rule: Extract<Rule, { template: 'MAX_WAGERING' }>): State {
  const { max, basis } = rule.value;
  let { draft, reasons } = state;
  const currency = currencyOf(draft);
  for (const at of inScope(rule, draft))
    for (const level of placesOf(draft, at)) {
      const before = valueAt(draft, at, 'wagering_requirement', level);
      if (typeof before !== 'number' || before <= max) continue;
      const onBasis =
        basis === undefined || partValue(draft, at, 'wagering_applies_to', level) === basis;
      if (!onBasis) continue;
      const previous = reasonAt(reasons, at, 'wagering_requirement', level);
      const head = levelHead(draft, at, level);
      draft = withValue(draft, at, 'wagering_requirement', max, level);
      reasons = replaceReason(reasons, {
        kind: 'rule',
        at,
        ...(level === undefined ? {} : { level }),
        field: 'wagering_requirement',
        rule_id: rule.id,
        template: 'MAX_WAGERING',
        applied: true,
        before,
        value: max,
        ...(previous === undefined ? {} : { previous }),
        text: `${head}${describe('wagering_requirement', max, currency)}: limited to ${valueText('wagering_requirement', max)} by ${ruleName(rule)}${beforeClause(previous, 'wagering_requirement', currency)}.`,
      });
    }
  return { ...state, draft, reasons };
}

/**
 * A wagering over a rule's maximum on another basis than the rule names: not convertible, so the
 * value stays; the reason says why (the check does not assess it, and never passes it).
 */
function wageringOnOtherBasis(state: State, rule: Extract<Rule, { template: 'MAX_WAGERING' }>) {
  const { max, basis } = rule.value;
  if (basis === undefined) return state;
  let { reasons } = state;
  const { draft } = state;
  for (const at of inScope(rule, draft))
    for (const level of placesOf(draft, at)) {
      const before = valueAt(draft, at, 'wagering_requirement', level);
      if (typeof before !== 'number' || before <= max) continue;
      const appliesTo = partValue(draft, at, 'wagering_applies_to', level);
      if (appliesTo === basis) continue;
      const previous = reasonAt(reasons, at, 'wagering_requirement', level);
      const stated =
        appliesTo === undefined
          ? 'states no basis'
          : `is on the ${valueText('wagering_applies_to', appliesTo).toLowerCase()}`;
      reasons = replaceReason(reasons, {
        kind: 'rule',
        at,
        ...(level === undefined ? {} : { level }),
        field: 'wagering_requirement',
        rule_id: rule.id,
        template: 'MAX_WAGERING',
        applied: false,
        before,
        value: before,
        ...(previous === undefined ? {} : { previous }),
        text: `${levelHead(draft, at, level)}${describe('wagering_requirement', before, currencyOf(draft))}: ${ruleName(rule)} limits wagering to ${valueText('wagering_requirement', max)} on the ${valueText('wagering_applies_to', basis).toLowerCase()}; this wagering ${stated}, which cannot be converted, so it was left as it is.`,
      });
    }
  return { ...state, reasons };
}

/** Every distinct text a rule's patterns match in the generated name and terms, as written. */
function matchesOf(rule: Extract<Rule, { template: 'PROHIBITED_PHRASE' }>, p: ParsedPromotion) {
  const found: string[] = [];
  for (const source of rule.value.patterns) {
    const compiled = compilePattern(source);
    const all = new RegExp(compiled.source, `${compiled.flags.replace('g', '')}g`);
    for (const text of [p.name, p.raw_text]) {
      for (const m of text.matchAll(all)) {
        const word = m[0];
        if (word.trim() === '') continue;
        if (!found.some((w) => w.toLowerCase() === word.toLowerCase())) found.push(word);
      }
    }
  }
  return found;
}

/** A rule note that is already there: the same rule, not applied, at the same place. */
const noted = (reasons: readonly Reason[], ruleId: string, at: At, field: string): boolean =>
  reasons.some(
    (r) =>
      r.kind === 'rule' && r.rule_id === ruleId && !r.applied && r.at === at && r.field === field,
  );

const sameWord = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * Takes the rule's words out of the generator's own prose (the name and the logic phrases). A
 * word that also sits in a value, a field label, a product label, or a logic phrase that would no
 * longer state its answer cannot be taken out without changing the offer: it is left everywhere,
 * a reason says so, and the check flags it.
 */
function removePhrases(
  state: State,
  rule: Extract<Rule, { template: 'PROHIBITED_PHRASE' }>,
  promotion: ParsedPromotion,
): State {
  const words = matchesOf(rule, promotion).filter((w) => !state.remove.some((r) => sameWord(r, w)));
  if (words.length === 0) return state;
  // Only the words that are gone from the whole text once removed from the prose are removed.
  const trial = finalize(state.draft, { remove: [...state.remove, ...words] });
  const left = matchesOf(rule, trial);
  const removable = words.filter((w) => !left.some((l) => sameWord(l, w)));
  const stuck = words.filter((w) => !removable.includes(w));
  const quoted = (ws: readonly string[]) => ws.map((w) => `"${w}"`).join(', ');
  const reasons = [...state.reasons];
  if (removable.length > 0) {
    reasons.push({
      kind: 'rule',
      at: 'promotion',
      field: 'raw_text',
      rule_id: rule.id,
      template: 'PROHIBITED_PHRASE',
      applied: true,
      removed: removable,
      text: `Removed ${quoted(removable)} because of ${ruleName(rule)}.`,
    });
  }
  if (stuck.length > 0 && !noted(reasons, rule.id, 'promotion', 'raw_text')) {
    reasons.push({
      kind: 'rule',
      at: 'promotion',
      field: 'raw_text',
      rule_id: rule.id,
      template: 'PROHIBITED_PHRASE',
      applied: false,
      text: `${quoted(stuck)} cannot be removed without changing the offer: ${stuck.length === 1 ? 'it is' : 'they are'} part of a value, a label or how the offer works. ${ruleName(rule).replace(/^./, (c) => c.toUpperCase())} flags it.`,
    });
  }
  return { ...state, remove: [...state.remove, ...removable], reasons };
}

type Target = readonly [At, string];

/**
 * The first of `targets` (where, which field) the filler can fill from competitor values, set with
 * a reason naming the rule; when none can, a reason on the first target saying it is left missing.
 */
function fillField(
  state: State,
  rule: Rule & { template: 'REQUIRED_FIELD' | 'CONDITIONAL_FIELD' },
  targets: readonly Target[],
  fill: Filler,
): State {
  const currency = currencyOf(state.draft);
  let cannot = true;
  for (const [at, field] of targets) {
    const result = fill(at, field);
    if (result === 'cannot') continue;
    cannot = false;
    if (result === 'none') continue;
    const previous = reasonAt(state.reasons, at, field);
    return {
      ...state,
      draft: withValue(state.draft, at, field, result.value),
      reasons: replaceReason(state.reasons, {
        kind: 'rule',
        at,
        field,
        rule_id: rule.id,
        template: rule.template,
        applied: true,
        value: result.value,
        sources: result.sources,
        ...(previous === undefined ? {} : { previous }),
        text: `${describe(field, result.value, currency)}: added because ${ruleName(rule)} asks for it; value from competitors, ${result.how}.`,
      }),
    };
  }
  const [at, field] = targets[0] as Target;
  // One note per rule: a second rule asking for the same missing field gets its own.
  if (noted(state.reasons, rule.id, at, field)) return state;
  const why = cannot
    ? 'it cannot be drafted from competitor values, so fill it in'
    : `no competitor states ${targets.length === 1 ? 'it' : 'any of them'}, so fill it in`;
  // The field is missing, so no value reason sits there: the note is added beside any other.
  return {
    ...state,
    reasons: [
      ...state.reasons,
      {
        kind: 'rule',
        at,
        field,
        rule_id: rule.id,
        template: rule.template,
        applied: false,
        text: `${labels(targets.map(([, f]) => f))}: ${ruleName(rule)} asks for this; ${why}.`,
      },
    ],
  };
}

/** Where each field lives for component `at`: a promotion field on the promotion. */
const targetsFor = (fields: readonly string[], at: number): Target[] =>
  fields.map((f) => [isPromotionField(f) ? 'promotion' : at, f] as const);

/** The same reading as the engine's REQUIRED_FIELD check, on the draft. */
function requireFields(
  state: State,
  rule: Extract<Rule, { template: 'REQUIRED_FIELD' }>,
  fill: Filler,
): State {
  let next = state;
  const scope = inScope(rule, state.draft);
  for (const group of rule.value.required) {
    if (group.some((f) => isPromotionField(f) && stated(next.draft, 'promotion', f))) continue;
    if (group.every(isPromotionField)) {
      next = fillField(next, rule, targetsFor(group, 0), fill);
      continue;
    }
    for (const at of scope) {
      if (group.some((f) => !isPromotionField(f) && stated(next.draft, at, f))) continue;
      next = fillField(next, rule, targetsFor(group, at), fill);
    }
  }
  return next;
}

/** The same reading as the engine's CONDITIONAL_FIELD check, on the draft. */
function conditionalFields(
  state: State,
  rule: Extract<Rule, { template: 'CONDITIONAL_FIELD' }>,
  fill: Filler,
): State {
  const { if: when, then } = rule.value;
  let next = state;
  const scope = inScope(rule, state.draft);
  if (scope.length === 0) return state;
  const onPromotion = (f: string) => isPromotionField(f) && stated(next.draft, 'promotion', f);
  if (isPromotionField(when)) {
    if (!stated(next.draft, 'promotion', when)) return state;
    const anywhere = then.some(
      (f) =>
        onPromotion(f) || (!isPromotionField(f) && scope.some((i) => stated(next.draft, i, f))),
    );
    if (!anywhere) next = fillField(next, rule, targetsFor(then, scope[0] as number), fill);
    return next;
  }
  for (const at of scope) {
    if (!stated(next.draft, at, when)) continue;
    if (then.some((f) => onPromotion(f) || (!isPromotionField(f) && stated(next.draft, at, f)))) {
      continue;
    }
    next = fillField(next, rule, targetsFor(then, at), fill);
  }
  return next;
}

function repairOne(state: State, rule: Rule, promotion: ParsedPromotion, fill: Filler): State {
  switch (rule.template) {
    case 'MAX_WAGERING':
      return lowerWagering(state, rule);
    case 'PROHIBITED_PHRASE':
      return removePhrases(state, rule, promotion);
    case 'REQUIRED_FIELD':
      return requireFields(state, rule, fill);
    case 'CONDITIONAL_FIELD':
      return conditionalFields(state, rule, fill);
    default:
      return state;
  }
}

/** A repair that leaves the draft invalid (or its text without words) is not made; it is said. */
function tryRepair(state: State, rule: Rule, promotion: ParsedPromotion, fill: Filler): State {
  const next = repairOne(state, rule, promotion, fill);
  if (next === state) return state;
  try {
    finalize(next.draft, { remove: next.remove });
    return next;
  } catch {
    if (noted(state.reasons, rule.id, 'promotion', 'raw_text')) return state;
    return {
      ...state,
      reasons: [
        ...state.reasons,
        {
          kind: 'rule',
          at: 'promotion',
          field: 'raw_text',
          rule_id: rule.id,
          template: rule.template as RepairedTemplate,
          applied: false,
          text: `${ruleName(rule).replace(/^./, (c) => c.toUpperCase())} asks for a change that could not be made without breaking the terms text, so it was not made.`,
        },
      ],
    };
  }
}

/** The draft and its removals: what a repair round must change to count as progress. */
const content = (state: State): string => JSON.stringify([state.draft, state.remove]);

const isBreach = (r: RuleResult): boolean => r.outcome === 'breach' && REPAIRED.has(r.template);

/**
 * The draft repaired against the rule set, at most `MAX_REPAIR_ROUNDS` times, as a finished
 * promotion with its reasons and the words taken out of its text (also kept in a reason, so a
 * chat edit that renders the text again keeps them out).
 */
export function repairDraft(
  draft: Draft,
  reasons: readonly Reason[],
  rules: ComplianceContext,
  fill: Filler,
): { readonly promotion: ParsedPromotion; readonly reasons: Reason[] } {
  const byId = new Map(rules.ruleset.rules.map((r) => [r.id, r]));
  let state: State = { draft, reasons: [...reasons], remove: [] };
  let promotion = finalize(state.draft);
  const check = (p: ParsedPromotion) =>
    checkMechanical({
      promotion: p,
      ruleset: rules.ruleset,
      jurisdictions: rules.jurisdictions,
      observedOn: rules.observedOn,
    });
  for (let round = 0; round < MAX_REPAIR_ROUNDS; round += 1) {
    const breaches = check(promotion).filter(isBreach);
    if (breaches.length === 0) break;
    const before = content(state);
    for (const breach of breaches) {
      const rule = byId.get(breach.rule_id);
      if (rule !== undefined) state = tryRepair(state, rule, promotion, fill);
    }
    // No change to the draft or its text: another round would find the same breaches.
    if (content(state) === before) break;
    promotion = finalize(state.draft, { remove: state.remove });
  }
  // A wagering the rule cannot judge on its basis: said, never silently left.
  for (const result of check(promotion)) {
    if (result.outcome !== 'not_assessed' || result.reason !== 'wagering_basis_unknown') continue;
    const rule = byId.get(result.rule_id);
    if (rule?.template === 'MAX_WAGERING') state = wageringOnOtherBasis(state, rule);
  }
  return { promotion, reasons: state.reasons };
}

/**
 * Every word a PROHIBITED_PHRASE repair took out of a generated promotion's text. With `ruleIds`,
 * only the words of rules still in that set: a deleted rule's words come back the next time the
 * text is written.
 */
export function removedWords(reasons: readonly Reason[], ruleIds?: ReadonlySet<string>): string[] {
  return reasons.flatMap((r) =>
    r.kind === 'rule' &&
    r.removed !== undefined &&
    (ruleIds === undefined || ruleIds.has(r.rule_id))
      ? r.removed
      : [],
  );
}
