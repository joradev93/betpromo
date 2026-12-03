/**
 * "What if" on the draft (S10i step 3, spec §6): the terms the manager can try, an in-memory copy
 * with the tried values, and the total for a number of players. Nothing here writes the draft
 * (decision 32): the copy lives only in the browser.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { rowOf } from '@betpromo/domain';
import type { PartEstimate } from './promotion.ts';
import type { Figure, Range } from './types.ts';

/** The terms the formulas read, in the order the panel shows them. */
export const KNOB_FIELDS = [
  'spins_count',
  'spin_value',
  'free_bet_amount',
  'wagering_requirement',
  'deposit_wagering_requirement',
  'match_percent',
  'max_bonus',
  'min_deposit',
  'reward_amount',
  'bonus_value',
  'cashback_percent',
  'prize_pool',
  'max_win',
] as const;

export type KnobField = (typeof KNOB_FIELDS)[number];

export interface Knob {
  /** `<at>:<field>` or `<at>.<level>:<field>`. */
  readonly key: string;
  readonly at: number;
  readonly level?: number;
  readonly field: KnobField;
  /** The draft's stated value; absent for a term the draft does not state. */
  readonly value?: number;
}

type Fields = Readonly<Record<string, unknown>>;

/** Rows where trying a wagering the draft does not state makes sense. */
const WAGERABLE = new Set(['deposit_offer', 'signup_reward', 'refer_a_friend', 'cashback']);

const stated = (f: Fields, at: number, level?: number): Knob[] =>
  KNOB_FIELDS.flatMap((field) => {
    const value = f[field];
    if (typeof value !== 'number') return [];
    const where = level === undefined ? String(at) : `${String(at)}.${String(level)}`;
    return [
      {
        key: `${where}:${field}`,
        at,
        ...(level === undefined ? {} : { level }),
        field,
        value,
      },
    ];
  });

export function knobsOf(promotion: ParsedPromotion): readonly Knob[] {
  return promotion.components.flatMap((component, at) => {
    const f = component as unknown as Fields;
    const own = stated(f, at);
    const levels = (component.levels ?? []).flatMap((level, l) =>
      stated(level as unknown as Fields, at, l),
    );
    const wagerFree = f['is_wager_free'] === true || f['wagering_applies_to'] === 'none';
    const wageringStated =
      own.some((k) => k.field === 'wagering_requirement') ||
      levels.some((k) => k.field === 'wagering_requirement');
    const tryWagering =
      WAGERABLE.has(rowOf(component.logic)) && !wagerFree && !wageringStated
        ? [
            {
              key: `${String(at)}:wagering_requirement`,
              at,
              field: 'wagering_requirement' as const,
            },
          ]
        : [];
    return [...own, ...tryWagering, ...levels];
  });
}

/** A copy of the promotion with the tried values; the promotion itself is never changed. */
export function withChanges(
  promotion: ParsedPromotion,
  changes: Readonly<Record<string, number>>,
): ParsedPromotion {
  const copy = structuredClone(promotion) as unknown as {
    components: Record<string, unknown>[];
  };
  for (const [key, value] of Object.entries(changes)) {
    const [where = '', field = ''] = key.split(':');
    const [at, level] = where.split('.').map(Number);
    const part = at === undefined ? undefined : copy.components[at];
    if (part === undefined) continue;
    if (level === undefined) {
      part[field] = value;
    } else {
      const levels = part['levels'] as Record<string, unknown>[] | undefined;
      const target = levels?.[level];
      if (target !== undefined) target[field] = value;
    }
  }
  return copy as unknown as ParsedPromotion;
}

const PER_PLAYER = [
  'value_at_avg_deposit',
  'value_per_player',
  'value_at_max_bonus',
  'value_at_min_deposit',
] as const;

/** A part's value per player: its own figure, or its levels' total. */
export function perPlayer(part: PartEstimate): Figure | undefined {
  if (part.levels.length > 0) {
    return part.total?.assumption.id === 'every_deposit' ? part.total.figure : undefined;
  }
  const e = part.estimate;
  if (e?.kind !== 'estimate') return undefined;
  for (const id of PER_PLAYER) {
    const f = e.figures.find((x) => x.id === id);
    if (f !== undefined) return f;
  }
  return undefined;
}

const better = (a: Figure, b: Figure): Figure => (b.range.high > a.range.high ? b : a);

/** Each choice group with the parts in it and the best of their values: the player picks one. */
export function choicesOf(
  parts: readonly PartEstimate[],
): { readonly group: string; readonly at: readonly number[]; readonly best: Figure }[] {
  const groups = new Map<string, PartEstimate[]>();
  for (const p of parts) {
    if (p.choice !== undefined) groups.set(p.choice, [...(groups.get(p.choice) ?? []), p]);
  }
  return [...groups].flatMap(([group, members]) => {
    const figures = members.map(perPlayer).filter((f): f is Figure => f !== undefined);
    const first = figures[0];
    if (members.length < 2 || first === undefined) return [];
    return [{ group, at: members.map((m) => m.at), best: figures.reduce(better, first) }];
  });
}

/**
 * The offer's value per player: every part's value summed, with only the best of each choice
 * group. Undefined when nothing has a value or a value is not modelled (wagering at break-even).
 */
export function perPlayerValue(
  parts: readonly PartEstimate[],
): { readonly range: Range; readonly upTo: boolean } | undefined {
  const best = new Map<string, Figure>();
  const free: Figure[] = [];
  for (const p of parts) {
    const f = perPlayer(p);
    if (f === undefined) continue;
    if (p.choice === undefined) free.push(f);
    else {
      const seen = best.get(p.choice);
      best.set(p.choice, seen === undefined ? f : better(seen, f));
    }
  }
  const figures = [...free, ...best.values()];
  if (figures.length === 0 || figures.some((f) => f.unreliable === true)) return undefined;
  return {
    range: {
      low: figures.reduce((s, f) => s + f.range.low, 0),
      high: figures.reduce((s, f) => s + f.range.high, 0),
    },
    upTo: figures.some((f) => f.bound === 'up_to'),
  };
}

/**
 * What the offer costs for this many players, of whom `takeUp` (0..1) take it: the value per player
 * × players × take-up. No total when the value per player is not known.
 */
export function totalFor(
  parts: readonly PartEstimate[],
  players: number,
  takeUp = 1,
): { readonly range: Range; readonly upTo: boolean } | undefined {
  if (!(players > 0) || !(takeUp > 0)) return undefined;
  const value = perPlayerValue(parts);
  if (value === undefined) return undefined;
  const k = players * takeUp;
  return { range: { low: value.range.low * k, high: value.range.high * k }, upTo: value.upTo };
}

/** How much more (+) or less (−) an offer is worth than a base, at the same RTP ends, in order. */
export function differenceOf(base: Range, other: Range): Range {
  const a = other.low - base.low;
  const b = other.high - base.high;
  return { low: Math.min(a, b), high: Math.max(a, b) };
}
