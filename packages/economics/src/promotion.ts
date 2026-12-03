/**
 * A whole promotion priced (spec §5.3 "Levels"). Levels are alternatives of one reward (schema.ts),
 * so each is priced on its own and never added up, with two exceptions where every level is really
 * paid: the deposits of a deposit offer ("if the player makes every deposit") and the place prizes
 * of a tournament ("sum of the stated prizes"). Components in one choice group stay apart.
 */
import type { Component, ParsedPromotion } from '@betpromo/domain';
import { rowOf } from '@betpromo/domain';
import { estimateComponent } from './estimate.ts';
import type { Assumption, DepositBasis, Estimate, EstimateContext, Figure } from './types.ts';

export interface LevelEstimate {
  readonly level: number;
  readonly condition: string;
  readonly estimate: Estimate;
}

export interface PartEstimate {
  /** The component's index in the promotion. */
  readonly at: number;
  /**
   * The component on its own. Absent when it has levels or deposit tiers: they carry its terms, and
   * the bare component would claim "wagering not stated" beside them.
   */
  readonly estimate?: Estimate;
  readonly levels: readonly LevelEstimate[];
  readonly total?: { readonly figure: Figure; readonly assumption: Assumption };
  /** The component's choice group: the player picks one of the parts that share it. */
  readonly choice?: string;
}

type Fields = Record<string, unknown>;

/** The component's own fields, without its levels and tiers. */
function bare(component: Component): Fields {
  return Object.fromEntries(
    Object.entries(component).filter(([key]) => key !== 'levels' && key !== 'deposits_covered'),
  );
}

/**
 * A level's or tier's stated fields over the component's own. `without` drops component fields
 * that describe the whole offer and must not repeat under each level (a prize pool, places paid).
 */
function merged(component: Component, over: Fields, without: readonly string[] = []): Component {
  const own = Object.fromEntries(
    Object.entries(bare(component)).filter(([key]) => !without.includes(key)),
  );
  const defined = Object.fromEntries(Object.entries(over).filter(([, v]) => v !== undefined));
  return { ...own, ...defined } as unknown as Component;
}

/** The whole-offer fields a level of each row must not inherit. */
const WHOLE_OFFER_ONLY: Readonly<Record<string, readonly string[]>> = {
  ranked_competition: ['prize_pool', 'places_paid'],
  random_drops: ['prize_pool'],
};

const amountOf = (f: Fields): number | undefined => {
  const v = f['reward_amount'] ?? f['bonus_value'];
  return typeof v === 'number' ? v : undefined;
};

type Tier = { deposit_number: number; match_percent?: number; max_bonus?: number };

const tiersOf = (f: Fields): readonly Tier[] | undefined =>
  f['deposits_covered'] as readonly Tier[] | undefined;

const tierFields = (tier: Tier): Fields => ({
  match_percent: tier.match_percent,
  max_bonus: tier.max_bonus,
});

/** Levels, deposit tiers, and deposit tiers inside a level (real offers state all three). */
function entriesOf(
  component: Component,
): { readonly condition: string; readonly fields: Fields }[] {
  if (component.levels !== undefined) {
    return component.levels.flatMap((level) => {
      const { condition, ...rest } = level as unknown as Fields & { condition: string };
      const fields = Object.fromEntries(
        Object.entries(rest).filter(([key]) => key !== 'deposits_covered'),
      );
      const tiers = tiersOf(level as unknown as Fields);
      if (tiers === undefined) return [{ condition, fields }];
      return tiers.map((tier) => ({
        condition: `${condition} · Deposit ${String(tier.deposit_number)}`,
        fields: { ...fields, ...tierFields(tier) },
      }));
    });
  }
  return (tiersOf(component as unknown as Fields) ?? []).map((tier) => ({
    condition: `Deposit ${String(tier.deposit_number)}`,
    fields: tierFields(tier),
  }));
}

function sumOf(figures: readonly Figure[], id: Figure['id']): Figure {
  const range = {
    low: figures.reduce((s, f) => s + f.range.low, 0),
    high: figures.reduce((s, f) => s + f.range.high, 0),
  };
  return { id, unit: 'money', range };
}

function figureOf(e: Estimate, ids: readonly string[]): Figure | undefined {
  if (e.kind !== 'estimate') return undefined;
  for (const id of ids) {
    const f = e.figures.find((x) => x.id === id);
    if (f !== undefined) return f;
  }
  return undefined;
}

const DEPOSIT_ORDER = [
  'value_at_avg_deposit',
  'value_at_max_bonus',
  'value_per_player',
  'value_at_min_deposit',
] as const;

/** The deposit every level of a total was priced at, in the words the total states. */
function basisOf(figures: readonly Figure[]): DepositBasis {
  const ids = new Set(figures.map((f) => f.id));
  if (ids.has('value_at_avg_deposit')) return 'avg_deposit';
  if (ids.has('value_at_min_deposit')) return ids.size === 1 ? 'min_deposit' : 'mixed';
  return ids.has('value_at_max_bonus') ? 'max_bonus' : 'stated';
}

function partOf(component: Component, at: number, context: EstimateContext): PartEstimate {
  const row = rowOf(component.logic);
  const entries = entriesOf(component);
  if (entries.length === 0) {
    return { at, estimate: estimateComponent(component, context), levels: [] };
  }
  const without = WHOLE_OFFER_ONLY[row] ?? [];

  if (row === 'ranked_competition') {
    // Each place prize is priced as a pool of its own; the places add up to what the tournament pays.
    const amounts = entries.map((e) => amountOf(e.fields));
    const levels = entries.map((e, i) => {
      const amount = amounts[i];
      const fields = amount === undefined ? e.fields : { ...e.fields, prize_pool: amount };
      return {
        level: i,
        condition: e.condition,
        estimate: estimateComponent(merged(component, fields, without), context),
      };
    });
    const statesPool = (component as unknown as Fields)['prize_pool'] !== undefined;
    const all = amounts.every((a): a is number => a !== undefined);
    if (statesPool || !all) return { at, levels };
    const pool = estimateComponent(
      merged(component, { prize_pool: amounts.reduce((s, a) => s + a, 0) }, ['places_paid']),
      context,
    );
    const figure = figureOf(pool, ['total_cost']);
    return figure === undefined
      ? { at, levels }
      : { at, levels, total: { figure, assumption: { id: 'stated_prizes' } } };
  }

  const deposits = row === 'deposit_offer';
  // A deposit level is priced at its own average deposit when the caller gives one.
  const levelContext = (i: number): EstimateContext => {
    const own = deposits ? context.levels?.[i]?.deposit : undefined;
    return own === undefined ? context : { ...context, deposit: own };
  };
  const levels = entries.map((e, i) => ({
    level: i,
    condition: e.condition,
    estimate: estimateComponent(merged(component, e.fields, without), levelContext(i)),
  }));
  if (!deposits || levels.length < 2) return { at, levels };
  // Each level at the average deposit when one is given, else at its full bonus, else at its
  // minimum deposit (owner, 2026-12-03: a draft with no maximum bonus still gets a total).
  const figures = levels.map((l) => figureOf(l.estimate, DEPOSIT_ORDER));
  // A total is never hidden (user test 7): capped levels make it an upper bound, a level the simple
  // model cannot price makes it "not modelled". Only a level with no figure, or one priced "from",
  // leaves no total.
  if (!figures.every((f): f is Figure => f !== undefined && f.bound !== 'from')) {
    return { at, levels };
  }
  // Each level counts only for the share of players who make that deposit (else everyone).
  const reach = figures.map((_, i) => context.levels?.[i]?.reach);
  const shares = reach.some((r) => r !== undefined);
  const basis = basisOf(figures);
  const assumption: Assumption = shares
    ? { id: 'every_deposit', at: basis, shares: true }
    : { id: 'every_deposit', at: basis };
  if (figures.some((f) => f.unreliable === true)) {
    const figure: Figure = {
      id: 'value_per_player',
      unit: 'money',
      range: { low: 0, high: 0 },
      unreliable: true,
    };
    return { at, levels, total: { figure, assumption } };
  }
  const sum = sumOf(
    figures.map((f, i) => {
      const r = reach[i] ?? 1;
      return { ...f, range: { low: f.range.low * r, high: f.range.high * r } };
    }),
    'value_per_player',
  );
  const bounded = figures.filter((f) => f.bound === 'up_to');
  const notes = [...new Set(bounded.map((f) => f.note))];
  const figure: Figure =
    bounded.length === 0
      ? sum
      : {
          ...sum,
          bound: 'up_to',
          ...(notes.length === 1 && notes[0] !== undefined ? { note: notes[0] } : {}),
        };
  return { at, levels, total: { figure, assumption } };
}

/** Days from the first to the last day of the offer, both counted; undefined without both dates. */
function offerDays(promotion: ParsedPromotion): number | undefined {
  const { starts_on: start, ends_on: end } = promotion;
  if (start === undefined || end === undefined) return undefined;
  const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(days) && days >= 0 ? days + 1 : undefined;
}

/** Every component of the promotion, priced. */
export function estimatePromotion(
  promotion: ParsedPromotion,
  context: EstimateContext = {},
): readonly PartEstimate[] {
  const days = context.offerDays ?? offerDays(promotion);
  const withDays = days === undefined ? context : { ...context, offerDays: days };
  return promotion.components.map((component, at) => {
    const part = partOf(component, at, withDays);
    return component.choice_group === undefined
      ? part
      : { ...part, choice: component.choice_group };
  });
}
