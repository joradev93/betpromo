/**
 * The deterministic generator (S09; decisions 31, 32; design doc Part 2). No model, no network,
 * no randomness: the operator's gaps, active verticals, competitor promotions and own promotions in,
 * a set of schema-valid `ParsedPromotion`s out, each with a reason for every value.
 *
 * - One proposal per gap (a comparison line competitors cover and the operator does not), the lines
 *   most competitors cover first, up to `count`.
 * - No gap (or no website, so nothing of the operator's to compare): the lines most competitors
 *   cover. No competitor promotion at all: a fixed starter list per vertical, logic answers only.
 * - A component takes the logic answers competitor components of its line state (the most common
 *   full set, so its row is the line's row) and the line's vertical.
 * - A value is set only from competitor values of the same line, by the stance rule (stance.ts).
 *   A field no competitor states is omitted, never filled (CLAUDE.md rule 2).
 * - Never outside the operator's active verticals (CLAUDE.md rule 8).
 * - No compliance judgement: the engine judges the result afterwards (S09 "Stop if").
 * - The operator's generation limits, then the rule set, adjust a draft afterwards (repair.ts):
 *   every value they change says so in its reason.
 * - One line only (`input.line`): one promotion for that line, whether or not it is a gap.
 */
import type { CompetitorParty, Form, Line } from '@betpromo/compare';
import { compare } from '@betpromo/compare';
import type {
  Component,
  LogicQuestion,
  LogicValue,
  ParsedPromotion,
  RuleRowId,
  Vertical,
} from '@betpromo/domain';
import {
  FIELD_KIND,
  LOGIC_QUESTIONS,
  LOGIC_QUESTION_NAMES,
  ROWS,
  ROW_NAMES,
  VERTICALS,
  rowOf,
} from '@betpromo/domain';
import { fieldLabel, valueText } from '@betpromo/alert/format';
import { z } from 'zod';
import type { Draft, DraftComponent } from './render.ts';
import { VERTICAL_LABEL, finalize } from './render.ts';
import type { Fill, Filler } from './repair.ts';
import { NO_FILL, applyLimits, repairDraft } from './repair.ts';
import type { DirectedField } from './stance.ts';
import {
  DIRECTED_FIELDS,
  DIRECTION,
  aggressiveDetail,
  bestValue,
  otherStance,
  valueFor,
} from './stance.ts';
import type {
  At,
  CompetitorInput,
  GeneratedPromotion,
  GenerationInput,
  GenerationSettings,
  Origin,
  Reason,
  SourceValue,
  Stance,
  TargetLine,
} from './types.ts';

/** The most a single generation produces. */
export const MAX_COUNT = 20;

const FORM_LABEL: Readonly<Record<Form, string>> = {
  cash: 'cash',
  bonus: 'bonus',
  free_bet: 'free bet',
  free_spins: 'free spins',
  tickets: 'tickets',
  prize: 'prize',
  points: 'points',
  mixed: 'mixed',
  not_stated: 'not stated',
};

type Answers = { readonly [Q in LogicQuestion]?: LogicValue<Q> };

/**
 * The fixed starter list, used only when no competitor promotion exists to learn from. Logic
 * answers only: values are left for the operator to set in chat.
 */
export const STARTERS: Readonly<Record<Exclude<Vertical, 'multi'>, readonly Answers[]>> = {
  casino: [
    { attaches_to: 'deposit', effect: 'deposit_match', reward_form: 'bonus' },
    { attaches_to: 'deposit', effect: 'reward', reward_form: 'free_spins' },
    { attaches_to: 'play', effect: 'share_back', reward_form: 'cash' },
  ],
  live_casino: [
    { attaches_to: 'play', effect: 'share_back', reward_form: 'cash' },
    { attaches_to: 'deposit', effect: 'deposit_match', reward_form: 'bonus' },
  ],
  sports: [
    {
      attaches_to: 'any_bet',
      earned_when: 'any_result',
      effect: 'reward',
      reward_form: 'free_bet',
    },
    { attaches_to: 'accumulator', effect: 'extra_winnings', reward_form: 'cash' },
  ],
  virtuals: [
    {
      attaches_to: 'any_bet',
      earned_when: 'any_result',
      effect: 'reward',
      reward_form: 'free_bet',
    },
  ],
  poker: [{ attaches_to: 'play', earned_when: 'rank', effect: 'reward', reward_form: 'cash' }],
  bingo: [{ attaches_to: 'free_entry', effect: 'reward', reward_form: 'prize' }],
};

function settingsSchema(active: readonly Vertical[]) {
  return z.strictObject({
    count: z.int().min(1).max(MAX_COUNT),
    verticals: z
      .array(z.enum(VERTICALS))
      .min(1)
      .refine((vs) => new Set(vs).size === vs.length, 'verticals must not repeat')
      .refine(
        (vs) => vs.every((v) => v !== 'multi' && active.includes(v)),
        `verticals must be among the operator's active verticals (${active.join(', ')})`,
      ),
    stance: z.enum(['aggressive', 'conservative']),
  });
}

const targetLineSchema = z.object({
  vertical: z.enum(VERTICALS.filter((v) => v !== 'multi') as [Vertical, ...Vertical[]]),
  row: z.enum(ROWS.map((r) => r.id) as [RuleRowId, ...RuleRowId[]]),
  form: z.enum([...LOGIC_QUESTIONS.reward_form, 'not_stated'] as [Form, ...Form[]]),
});

/**
 * A comparison line from outside (a /compare request): a known product (never `multi`), a known
 * comparison row and a known reward form, and nothing else. Throws otherwise.
 */
export function parseTargetLine(raw: unknown): TargetLine {
  const { vertical, row, form } = targetLineSchema.parse(raw);
  return { vertical, row, form };
}

/** Validated settings, or a thrown error naming what is wrong. */
export function parseSettings(raw: unknown, active: readonly Vertical[]): GenerationSettings {
  return settingsSchema(active.filter((v) => v !== 'multi')).parse(raw);
}

/** One competitor component in a line, with where it came from. */
interface Match {
  readonly competitor: CompetitorInput;
  readonly promotionId: string;
  readonly promotion: ParsedPromotion;
  readonly component: Component;
}

const source = (m: Match, value: string | number): SourceValue => ({
  competitor_id: m.competitor.id,
  competitor_label: m.competitor.label,
  promotion_id: m.promotionId,
  promotion_name: m.promotion.name,
  value,
});

/**
 * Whether a competitor component is on one comparison line: the competitor reads that vertical,
 * the component is in it (or is multi-product), and its row and reward form are the line's. The
 * generator and the chat context both use it, so "same line" means one thing.
 */
export function onLine(
  competitor: CompetitorInput,
  component: Component,
  line: TargetLine,
): boolean {
  if (competitor.presence[line.vertical] !== 'present') return false;
  if (component.vertical !== line.vertical && component.vertical !== 'multi') return false;
  if (rowOf(component.logic) !== line.row) return false;
  return (component.logic.reward_form?.value ?? 'not_stated') === line.form;
}

function matchesOf(
  competitors: readonly CompetitorInput[],
  vertical: Vertical,
  row: RuleRowId,
  form: Form,
): Match[] {
  const out: Match[] = [];
  for (const competitor of competitors) {
    for (const { id, promotion } of competitor.promotions) {
      for (const component of promotion.components) {
        if (!onLine(competitor, component, { vertical, row, form })) continue;
        out.push({ competitor, promotionId: id, promotion, component });
      }
    }
  }
  return out;
}

const answersOf = (component: Component): Answers =>
  Object.fromEntries(
    LOGIC_QUESTION_NAMES.flatMap((q) => {
      const answer = component.logic[q];
      return answer === undefined ? [] : [[q, answer.value]];
    }),
  ) as Answers;

/** The most common full set of answers among the line's components (ties: the first key). */
function commonAnswers(matches: readonly Match[]): { answers: Answers; from: Match[] } {
  const groups = new Map<string, Match[]>();
  for (const m of matches) {
    const key = JSON.stringify(answersOf(m.component));
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const [key, from] = [...groups.entries()].sort(
    ([a, x], [b, y]) => y.length - x.length || (a < b ? -1 : a > b ? 1 : 0),
  )[0] as [string, Match[]];
  return { answers: JSON.parse(key) as Answers, from };
}

/** The value most sources state; ties go to the first in `order`, then alphabetical. */
function mostCommon<T extends string>(
  values: readonly T[],
  order: readonly T[] = [],
): T | undefined {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const rank = (v: T) => (order.includes(v) ? order.indexOf(v) : order.length);
  return [...counts.entries()].sort(
    ([a, x], [b, y]) => y - x || rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0),
  )[0]?.[0];
}

/** Money values are only comparable in one currency. */
const isMoneyField = (field: string): boolean =>
  (FIELD_KIND as Readonly<Record<string, string>>)[field] === 'money';

const WAGERING_BASES = ['bonus', 'deposit_and_bonus', 'winnings', 'none', 'unstated'] as const;

function describe(field: string, value: unknown, currency: string | undefined): string {
  return `${fieldLabel(field)} ${valueText(field, value, currency)}`;
}

/** "a", "a and b", "a, b and c". */
const andList = (items: readonly string[]): string =>
  items.length <= 2
    ? items.join(' and ')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`;

/** The sources grouped by competitor, in the order each competitor first appears. */
function byCompetitor(sources: readonly SourceValue[]): SourceValue[][] {
  const groups = new Map<string, SourceValue[]>();
  for (const s of sources) groups.set(s.competitor_id, [...(groups.get(s.competitor_id) ?? []), s]);
  return [...groups.values()];
}

/**
 * "35x (alpha.example · Alpha welcome), 30x and 40x (beta.example · Beta welcome and Beta
 * reload)": each competitor named once, its values in the order of its promotions' names.
 */
function sourceList(sources: readonly SourceValue[], field: string, currency?: string): string {
  return byCompetitor(sources)
    .map(
      (group) =>
        `${andList(group.map((s) => valueText(field, s.value, currency)))} (${group[0]?.competitor_label ?? ''} · ${andList(group.map((s) => s.promotion_name))})`,
    )
    .join(', ');
}

/**
 * How far `value` is from the best competitor value, in the field's own unit: "1 more", "3x
 * less", "5 percentage points more". The real difference, whatever rounding, the one-unit minimum
 * or a cap made of the 10% step. Undefined when they are equal.
 */
export function differenceFromBest(
  field: string,
  value: number,
  best: number,
  currency: string | undefined,
): string | undefined {
  const cents = Math.round(value * 100) - Math.round(best * 100);
  if (cents === 0) return undefined;
  const diff = Math.abs(cents) / 100;
  const amount =
    (FIELD_KIND as Readonly<Record<string, string>>)[field] === 'percent'
      ? `${String(diff)} percentage ${diff === 1 ? 'point' : 'points'}`
      : valueText(field, diff, currency);
  return `${amount} ${cents > 0 ? 'more' : 'less'}`;
}

function valueReasonText(
  field: DirectedField,
  values: readonly number[],
  value: number,
  stance: Stance,
  sources: readonly SourceValue[],
  decisive: readonly SourceValue[],
  currency: string | undefined,
): string {
  const head = describe(field, value, currency);
  if (stance === 'conservative') {
    return `${head}: conservative stance, the median of ${String(sources.length)} competitor ${sources.length === 1 ? 'value' : 'values'}: ${sourceList(sources, field, currency)}.`;
  }
  const { best, stoppedAt } = aggressiveDetail(field, values);
  const difference = differenceFromBest(field, value, best, currency);
  if (difference === undefined) {
    return `${head}: aggressive stance; the best competitor value, ${sourceList(decisive, field, currency)}, cannot be bettered, so it is matched.`;
  }
  const limit =
    stoppedAt === undefined
      ? ''
      : ` ${valueText(field, stoppedAt, currency)} is the ${DIRECTION[field] === 'higher' ? 'most' : 'least'} it can be.`;
  return `${head}: aggressive stance, ${difference} than the best competitor value, ${sourceList(decisive, field, currency)}.${limit}`;
}

interface Built {
  readonly draft: DraftComponent;
  readonly top: Record<string, unknown>;
  readonly reasons: Reason[];
  /** The generator's value for any field of this line, for the rule repair. */
  readonly fill: Filler;
}

function valueReason(
  at: 'promotion' | number,
  field: DirectedField,
  sources: readonly SourceValue[],
  stance: Stance,
  currency: string | undefined,
): Reason {
  const values = sources.map((s) => s.value as number);
  const { value, rule } = valueFor(stance, field, values);
  const decisiveValue = stance === 'conservative' ? value : bestValue(field, values);
  const decisive = sources.filter((s) => s.value === decisiveValue);
  const alt = otherStance(stance);
  return {
    kind: 'value',
    at,
    field,
    value,
    stance,
    rule,
    sources,
    decisive,
    alternative: { stance: alt, value: valueFor(alt, field, values).value },
    text: valueReasonText(field, values, value, stance, sources, decisive, currency),
  };
}

/** Kinds of a stated choice: filled with the value most competitors state. */
const CHOICE_KINDS: ReadonlySet<string> = new Set([
  'boolean',
  'wagering_applies_to',
  'recurrence',
  'cashback_basis',
]);

/** Promotion-level fields the generator may fill from competitor promotions of the line. */
const PROMOTION_CHOICES: ReadonlySet<string> = new Set(['new_customers_only', 'currency']);

/** How a line's competitor values are read: in one currency, wagering on one basis. */
interface LineValues {
  readonly matches: readonly Match[];
  readonly stance: Stance;
  readonly currency: string | undefined;
  readonly basis: string | undefined;
}

const basisOf = (m: Match): string => m.component.wagering_applies_to ?? 'unstated';

function lineValues(
  matches: readonly Match[],
  stance: Stance,
  ownCurrency: string | undefined,
): LineValues {
  // Money is comparable only in one currency: the operator's own, when their promotions state
  // one (a competitor value in another currency is left out, never converted); else the one most
  // of these competitor promotions state.
  const currency =
    ownCurrency ??
    mostCommon(
      matches.flatMap((m) => (m.promotion.currency === undefined ? [] : [m.promotion.currency])),
    );
  // Wagering values are comparable only on one basis: the one most of them state.
  const wagering = matches.filter((m) => typeof m.component.wagering_requirement === 'number');
  const basis = mostCommon(wagering.map(basisOf), WAGERING_BASES);
  return { matches, stance, currency, basis };
}

const inCurrency = (line: LineValues, m: Match): boolean =>
  line.currency !== undefined && m.promotion.currency === line.currency;

/** The stance value of a directed field and its reason; undefined when no competitor states it. */
function directedReason(line: LineValues, at: At, field: DirectedField): Reason | undefined {
  if (field === 'min_deposit') {
    // A promotion-level term, stated on the promotion or on the component.
    if (at !== 'promotion') return undefined;
    const deposits = line.matches.flatMap((m) => {
      if (!inCurrency(line, m)) return [];
      const v = m.component.min_deposit ?? m.promotion.min_deposit;
      return typeof v === 'number' ? [source(m, v)] : [];
    });
    if (deposits.length === 0) return undefined;
    return valueReason('promotion', 'min_deposit', deposits, line.stance, line.currency);
  }
  if (at === 'promotion') return undefined;
  let pool = line.matches.filter((m) => typeof m.component[field] === 'number');
  if (isMoneyField(field)) pool = pool.filter((m) => inCurrency(line, m));
  if (field === 'wagering_requirement') pool = pool.filter((m) => basisOf(m) === line.basis);
  if (pool.length === 0) return undefined;
  const sources = pool.map((m) => source(m, m.component[field] as number));
  return valueReason(at, field, sources, line.stance, line.currency);
}

const competitorNames = (sources: readonly SourceValue[]): string =>
  andList([...new Set(sources.map((s) => s.competitor_label))]);

/** The value most of the line's competitor promotions state for a choice field. */
function choiceFill(
  line: LineValues,
  at: At,
  field: string,
  from: readonly Match[] = line.matches,
  allowed: (value: unknown) => boolean = () => true,
): Fill | 'none' {
  const stating = from.flatMap((m) => {
    const v =
      at === 'promotion'
        ? (m.promotion as unknown as Readonly<Record<string, unknown>>)[field]
        : (m.component as unknown as Readonly<Record<string, unknown>>)[field];
    return v === undefined || v === null || !allowed(v) ? [] : [{ m, v }];
  });
  if (stating.length === 0) return 'none';
  const keyed = stating.map((s) => ({ ...s, key: JSON.stringify(s.v) }));
  const key = mostCommon(keyed.map((s) => s.key)) as string;
  const chosen = keyed.filter((s) => s.key === key);
  const value = chosen[0]?.v;
  const sources = chosen.map(({ m }) =>
    source(m, typeof value === 'number' ? value : String(value)),
  );
  return { value, sources, how: `the one most of them state (${competitorNames(sources)})` };
}

/** The generator's value for any field of this line (see `Filler` in repair.ts). */
function fillerOf(line: LineValues): Filler {
  return (at, field) => {
    if (field.startsWith('logic.')) return 'cannot';
    const directed = (DIRECTED_FIELDS as readonly string[]).includes(field);
    if (directed && (field === 'min_deposit') === (at === 'promotion')) {
      const reason = directedReason(line, at, field as DirectedField);
      if (reason === undefined || reason.kind !== 'value') return 'none';
      return {
        value: reason.value,
        sources: reason.sources,
        how:
          reason.rule === 'median'
            ? 'the median competitor value (conservative stance)'
            : 'better than the best competitor value (aggressive stance)',
      };
    }
    if (at === 'promotion') {
      return PROMOTION_CHOICES.has(field) ? choiceFill(line, at, field) : 'cannot';
    }
    const kind = (FIELD_KIND as Readonly<Record<string, string>>)[field];
    if (kind === undefined || !CHOICE_KINDS.has(kind)) return 'cannot';
    // With a wagering multiplier in the draft, its basis comes only from the competitor values
    // the multiplier came from, and the draft is never called wager-free.
    const wagering = line.matches.filter(
      (m) => typeof m.component.wagering_requirement === 'number' && basisOf(m) === line.basis,
    );
    if (wagering.length > 0) {
      if (field === 'wagering_applies_to') {
        return choiceFill(line, at, field, wagering, (v) => v !== 'none');
      }
      if (field === 'is_wager_free')
        return choiceFill(line, at, field, wagering, (v) => v !== true);
    }
    return choiceFill(line, at, field);
  };
}

/** One level value as the competitor states it: a number, a word or a yes/no. */
const isPlain = (v: unknown): v is string | number | boolean =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/** The level fields the draft copies: plain values every level states (never a structured one). */
function levelFieldsOf(levels: readonly Readonly<Record<string, unknown>>[]): string[] {
  const first = levels[0] ?? {};
  return Object.keys(first).filter(
    (f) => f !== 'condition' && levels.every((level) => isPlain(level[f])),
  );
}

/**
 * A competitor component's levels as the draft copies them: its `levels`, else its deposit tiers
 * (`deposits_covered`) as levels "Deposit 1", "Deposit 2"… (user test 8, 2026-12-03: a three-deposit
 * welcome offer stated as tiers gave a draft with no match % and no maximum bonus). The tier's
 * number is structure and is not copied.
 */
function statedLevels(component: Match['component']): readonly Readonly<Record<string, unknown>>[] {
  const own = component.levels as readonly Readonly<Record<string, unknown>>[] | undefined;
  if (own !== undefined && own.length > 0) return own;
  const tiers = (component as unknown as Readonly<Record<string, unknown>>)['deposits_covered'] as
    readonly Readonly<Record<string, unknown>>[] | undefined;
  return (tiers ?? []).map(({ deposit_number: n, ...rest }) => ({
    condition: `Deposit ${String(n)}`,
    ...rest,
  }));
}

/**
 * The competitor component whose levels the draft copies (owner decision 2026-12-02, "copy all
 * levels"): one that states its values as levels, in the draft's currency when a level holds
 * money. With several, the one with the most levels; ties go to the first.
 */
function levelledSource(line: LineValues): Match | undefined {
  const usable = line.matches.filter((m) => {
    const levels = statedLevels(m.component);
    if (levels.length === 0) return false;
    const fields = levelFieldsOf(levels);
    if (fields.length === 0) return false;
    return !fields.some(isMoneyField) || inCurrency(line, m);
  });
  return [...usable].sort(
    (a, b) => statedLevels(b.component).length - statedLevels(a.component).length,
  )[0];
}

/** "Level 2 (Second deposit)". */
const levelName = (i: number, condition: unknown): string =>
  `Level ${String(i + 1)}${typeof condition === 'string' ? ` (${condition})` : ''}`;

/**
 * The draft's levels from one competitor component: each level's condition and plain values,
 * every directed value pitched by the stance against that competitor's value of the same level.
 */
function copyLevels(
  line: LineValues,
  m: Match,
): {
  readonly levels: Record<string, unknown>[];
  readonly fields: string[];
  readonly reasons: Reason[];
} {
  const stated = statedLevels(m.component);
  const fields = levelFieldsOf(stated);
  const reasons: Reason[] = [];
  const from = `as ${m.competitor.label} · ${m.promotion.name} states it for this level`;
  const levels = stated.map((level, i) => {
    const name = levelName(i, level['condition']);
    const out: Record<string, unknown> = { condition: level['condition'] };
    reasons.push({
      kind: 'most_common',
      at: 0,
      level: i,
      field: 'condition',
      value: String(level['condition']),
      sources: [source(m, String(level['condition']))],
      text: `${name}: the condition ${from}.`,
    });
    for (const field of fields) {
      const value = level[field] as string | number | boolean;
      if ((DIRECTED_FIELDS as readonly string[]).includes(field) && typeof value === 'number') {
        const reason = valueReason(
          0,
          field as DirectedField,
          [source(m, value)],
          line.stance,
          line.currency,
        );
        out[field] = (reason as { value: number }).value;
        reasons.push({ ...reason, level: i, text: `${name}: ${reason.text}` });
        continue;
      }
      out[field] = value;
      reasons.push({
        kind: 'most_common',
        at: 0,
        level: i,
        field,
        value: String(value),
        sources: [source(m, typeof value === 'number' ? value : String(value))],
        text: `${name}: ${describe(field, value, line.currency)}, ${from}.`,
      });
    }
    return out;
  });
  return { levels, fields, reasons };
}

/** One component and its promotion-level fields from the competitor components of one line. */
function build(
  line: { vertical: Vertical; row: RuleRowId; form: Form },
  matches: readonly Match[],
  stance: Stance,
  kind: 'gap' | 'common',
  ownCurrency: string | undefined,
): Built {
  const reasons: Reason[] = [];
  const { answers, from } = commonAnswers(matches);
  for (const q of LOGIC_QUESTION_NAMES) {
    const value = answers[q];
    if (value === undefined) continue;
    reasons.push({
      kind: 'logic',
      at: 0,
      field: `logic.${q}`,
      value,
      rule: kind,
      sources: from.map((m) => source(m, value)),
      text: `${fieldLabel(`logic.${q}`)} "${value.replace(/_/g, ' ')}": what ${String(from.length)} competitor ${from.length === 1 ? 'promotion' : 'promotions'} on the line "${ROW_NAMES[line.row]} · ${FORM_LABEL[line.form]}" state.`,
    });
  }
  reasons.push({
    kind: 'logic',
    at: 0,
    field: 'vertical',
    value: line.vertical,
    rule: kind,
    sources: matches.map((m) => source(m, m.component.vertical)),
    text: `${VERTICAL_LABEL[line.vertical]}: the vertical of the line competitors cover.`,
  });

  const values = lineValues(matches, stance, ownCurrency);
  const { currency, basis } = values;

  const fields: Record<string, unknown> = {};
  const top: Record<string, unknown> = {};

  // A competitor offer stated as levels is copied level by level; a field the levels hold is
  // never also set on the component or the promotion (domain schema, S03 contract).
  const levelled = levelledSource(values);
  const copied = levelled === undefined ? undefined : copyLevels(values, levelled);
  const inLevels = new Set(copied?.fields ?? []);
  if (copied !== undefined) {
    fields['levels'] = copied.levels;
    reasons.push(...copied.reasons);
    const levelBasis = levelled?.component.wagering_applies_to;
    if (inLevels.has('wagering_requirement') && levelBasis !== undefined && levelBasis !== 'none') {
      fields['wagering_applies_to'] = levelBasis;
      reasons.push({
        kind: 'most_common',
        at: 0,
        field: 'wagering_applies_to',
        value: levelBasis,
        sources: [source(levelled as Match, levelBasis)],
        text: `${describe('wagering_applies_to', levelBasis, currency)}: the basis ${levelled?.competitor.label ?? ''} states for the wagering of its levels.`,
      });
    }
  }

  for (const field of DIRECTED_FIELDS) {
    if (field === 'min_deposit') continue; // a promotion-level term, below
    if (inLevels.has(field)) continue;
    const reason = directedReason(values, 0, field);
    if (reason === undefined) continue;
    fields[field] = (reason as { value: number }).value;
    reasons.push(reason);
  }
  if (
    fields['wagering_requirement'] !== undefined &&
    fields['wagering_applies_to'] === undefined &&
    basis !== undefined &&
    basis !== 'unstated'
  ) {
    fields['wagering_applies_to'] = basis;
    const sources = matches
      .filter((m) => typeof m.component.wagering_requirement === 'number' && basisOf(m) === basis)
      .map((m) => source(m, basis));
    reasons.push({
      kind: 'most_common',
      at: 0,
      field: 'wagering_applies_to',
      value: basis,
      sources,
      text: `${describe('wagering_applies_to', basis, currency)}: the basis most competitor wagering values state, so the wagering is compared like for like.`,
    });
  }

  const deposit = inLevels.has('min_deposit')
    ? undefined
    : directedReason(values, 'promotion', 'min_deposit');
  if (deposit !== undefined) {
    top['min_deposit'] = (deposit as { value: number }).value;
    reasons.push(deposit);
  }

  const usesMoney =
    Object.keys(fields).some(isMoneyField) ||
    [...inLevels].some(isMoneyField) ||
    top['min_deposit'] !== undefined;
  if (usesMoney && currency !== undefined) {
    top['currency'] = currency;
    reasons.push({
      kind: 'most_common',
      at: 'promotion',
      field: 'currency',
      value: currency,
      sources: matches.filter((m) => inCurrency(values, m)).map((m) => source(m, currency)),
      text:
        ownCurrency === undefined
          ? `Currency ${currency}: the currency the competitor promotions on this line state; money values are compared only in it.`
          : `Currency ${currency}: the currency your own promotions state; only competitor money values in it are used.`,
    });
  }

  return {
    draft: { vertical: line.vertical, logic: answers, ...fields },
    top,
    reasons,
    fill: fillerOf(values),
  };
}

/** The name of a draft of a line, as every generated draft is named. */
export function nameOf(vertical: Vertical, row: RuleRowId, form: Form): string {
  return `${ROW_NAMES[row]} · ${FORM_LABEL[form]} (${VERTICAL_LABEL[vertical]})`;
}

interface Candidate {
  readonly vertical: Vertical;
  readonly line: Line;
  readonly coveredBy: number;
  readonly order: number;
  /** Competitors cover it and the operator does not. */
  readonly gap: boolean;
}

/** Every line of the chosen verticals, with how many competitors cover it. */
function allLines(input: GenerationInput, verticals: readonly Vertical[]): Candidate[] {
  const parties: CompetitorParty[] = input.competitors.map((c) => ({
    id: c.id,
    label: c.label,
    presence: c.presence,
    promotions: c.promotions.map((p) => p.promotion),
  }));
  const result = compare({ verticals, own: input.own, competitors: parties });
  const ids = input.competitors.map((c) => c.id);
  return result.tables.flatMap((table) =>
    table.lines.map((line, order) => ({
      vertical: table.vertical,
      line,
      order,
      coveredBy: ids.filter((id) => line.cells[id] === 'covered').length,
      gap: table.gaps.includes(line.key),
    })),
  );
}

function candidates(
  input: GenerationInput,
  verticals: readonly Vertical[],
): { kind: 'gap' | 'common'; list: Candidate[] } {
  const all = allLines(input, verticals);
  const rank = (list: Candidate[]) =>
    [...list].sort(
      (a, b) =>
        b.coveredBy - a.coveredBy ||
        VERTICALS.indexOf(a.vertical) - VERTICALS.indexOf(b.vertical) ||
        a.order - b.order,
    );
  const gaps = all.filter((c) => c.gap);
  if (gaps.length > 0) return { kind: 'gap', list: rank(gaps) };
  return {
    kind: 'common',
    list: rank(all.filter((c) => c.coveredBy > 0 && c.line.form !== 'not_stated')),
  };
}

/** A draft before limits and rules, with what it needs to be finished. */
interface Proposal {
  readonly draft: Draft;
  readonly reasons: readonly Reason[];
  readonly origin: Origin;
  readonly fill: Filler;
}

function starterLineup(verticals: readonly Vertical[], count: number): Proposal[] {
  const lists = verticals.map((v) => ({ v, list: STARTERS[v as Exclude<Vertical, 'multi'>] }));
  const out: Proposal[] = [];
  const longest = Math.max(...lists.map((l) => l.list.length));
  // Round robin across the chosen verticals, so a small count still spans them.
  for (let i = 0; i < longest && out.length < count; i += 1) {
    for (const { v, list } of lists) {
      const answers = list[i];
      if (answers === undefined || out.length >= count) continue;
      const row = rowOf(
        Object.fromEntries(
          Object.entries(answers).map(([q, value]) => [q, { value, evidence: value }]),
        ),
      ) as RuleRowId;
      const form: Form = answers.reward_form ?? 'not_stated';
      const reasons: Reason[] = [
        ...LOGIC_QUESTION_NAMES.flatMap((q): Reason[] => {
          const value = answers[q];
          if (value === undefined) return [];
          return [
            {
              kind: 'logic',
              at: 0,
              field: `logic.${q}`,
              value,
              rule: 'starter',
              sources: [],
              text: `${fieldLabel(`logic.${q}`)} "${value.replace(/_/g, ' ')}": part of a common ${VERTICAL_LABEL[v].toLowerCase()} starter offer. No competitor promotion is on a comparable line, so no values are set; set them in chat.`,
            },
          ];
        }),
        {
          kind: 'logic',
          at: 0,
          field: 'vertical',
          value: v,
          rule: 'starter',
          sources: [],
          text: `${VERTICAL_LABEL[v]}: one of your active products.`,
        },
      ];
      out.push({
        draft: { name: nameOf(v, row, form), components: [{ vertical: v, logic: answers }] },
        reasons,
        origin: { kind: 'starter', vertical: v, row, form, covered_by: 0 },
        fill: NO_FILL,
      });
    }
  }
  return out;
}

/** The proposal for one line competitors cover. */
function propose(
  input: GenerationInput,
  c: Candidate,
  kind: 'gap' | 'common',
  stance: Stance,
  ownCurrency: string | undefined,
): Proposal {
  const line = { vertical: c.vertical, row: c.line.row, form: c.line.form };
  const matches = matchesOf(input.competitors, c.vertical, c.line.row, c.line.form);
  const built = build(line, matches, stance, kind, ownCurrency);
  return {
    draft: {
      name: nameOf(c.vertical, c.line.row, c.line.form),
      ...built.top,
      components: [built.draft],
    },
    reasons: built.reasons,
    origin: { kind, ...line, covered_by: c.coveredBy },
    fill: built.fill,
  };
}

/**
 * The finished promotion: the operator's generation limits applied to the stance values, then the
 * draft repaired against the rule set (repair.ts), then rendered and validated.
 */
function finish(input: GenerationInput, proposal: Proposal): GeneratedPromotion {
  let { draft } = proposal;
  let reasons = [...proposal.reasons];
  if (input.limits !== undefined) ({ draft, reasons } = applyLimits(draft, reasons, input.limits));
  if (input.rules === undefined) {
    return { promotion: finalize(draft), reasons, origin: proposal.origin };
  }
  const repaired = repairDraft(draft, reasons, input.rules, proposal.fill);
  return { promotion: repaired.promotion, reasons: repaired.reasons, origin: proposal.origin };
}

/** One line: a gap, or a line competitors cover that the operator covers too. */
function lineProposal(
  input: GenerationInput,
  target: TargetLine,
  verticals: readonly Vertical[],
  stance: Stance,
  ownCurrency: string | undefined,
): Proposal {
  if (!verticals.includes(target.vertical)) {
    throw new Error(`the line's product ${target.vertical} is not among the chosen products`);
  }
  const found = allLines(input, [target.vertical]).find(
    (c) => c.line.row === target.row && c.line.form === target.form && c.coveredBy > 0,
  );
  if (found === undefined) {
    throw new Error(
      `no competitor promotion is on the line ${target.vertical} · ${target.row} · ${target.form}`,
    );
  }
  return propose(input, found, found.gap ? 'gap' : 'common', stance, ownCurrency);
}

/** A set of generated promotions for the operator (see the file comment for the rules). */
export function generate(input: GenerationInput): GeneratedPromotion[] {
  const settings = parseSettings(input.settings, input.verticals);
  const verticals = VERTICALS.filter((v) => settings.verticals.includes(v));
  const ownCurrency = mostCommon(
    input.own.flatMap((p) => (p.currency === undefined ? [] : [p.currency])),
  );
  if (input.line !== undefined) {
    return [
      finish(input, lineProposal(input, input.line, verticals, settings.stance, ownCurrency)),
    ];
  }
  const { kind, list } = candidates(input, verticals);
  const proposals =
    list.length === 0
      ? starterLineup(verticals, settings.count)
      : list
          .slice(0, settings.count)
          .map((c) => propose(input, c, kind, settings.stance, ownCurrency));
  return proposals.map((p) => finish(input, p));
}

/**
 * One promotion for one comparison line (a /compare row), with the same origin, reasons, limits
 * and repairs as a batch. `settings.count` is ignored. Throws when no competitor promotion is on
 * the line, or its product is not among `settings.verticals`.
 */
export function generateLine(
  input: GenerationInput & { readonly line: TargetLine },
): GeneratedPromotion {
  const [one] = generate(input);
  if (one === undefined) throw new Error('nothing was generated for the line');
  return one;
}
