/**
 * The two stances (decision 31's "aggressive or conservative"), as fixed arithmetic over the
 * competitor values of one comparison line. No model, no randomness: the same values always give
 * the same result.
 *
 * - Conservative: the median competitor value. With an even count, the less generous of the two
 *   middle values, so the result is always a value some competitor states.
 * - Aggressive: better for the player than the best competitor value by `STEP_PERCENT` (10%) of
 *   the best value, rounded in the player's favour to whole units when the best value is whole
 *   (cents otherwise; counts are always whole), and always at least one unit better. It stops at
 *   the field's floor or cap; a best value already at the floor or cap is matched, not beaten.
 *
 * Only fields with a clear direction for the player are generated (`DIRECTION`). A field without
 * one (e.g. `original_odds`, `duration_days`) is never set: the generator cannot say which value
 * is "better", so it cannot justify one.
 */
import type { FieldKind } from '@betpromo/domain';
import { FIELD_KIND } from '@betpromo/domain';
import type { Stance, ValueRule } from './types.ts';

/** The aggressive step: 10 percent of the best competitor value. */
export const STEP_PERCENT = 10;

/** `higher`: more is better for the player; `lower`: less is better. */
export const DIRECTION = {
  // percent
  match_percent: 'higher',
  cashback_percent: 'higher',
  boost_percent: 'higher',
  discount_percent: 'higher',
  rakeback_percent: 'higher',
  jackpot_share: 'higher',
  // money
  max_bonus: 'higher',
  reward_amount: 'higher',
  max_amount: 'higher',
  prize_pool: 'higher',
  bonus_value: 'higher',
  max_payout: 'higher',
  max_refund: 'higher',
  max_stake_covered: 'higher',
  spin_value: 'higher',
  free_bet_amount: 'higher',
  reward_value: 'higher',
  play_value: 'higher',
  keep_winnings_cap: 'higher',
  ticket_value: 'higher',
  max_win: 'higher',
  max_stake: 'higher',
  min_deposit: 'lower',
  min_stake: 'lower',
  entry_cost: 'lower',
  qualifying_stake: 'lower',
  // count
  spins_count: 'higher',
  places_paid: 'higher',
  winners_count: 'higher',
  legs_lost_covered: 'higher',
  token_count: 'higher',
  spins_per_day: 'higher',
  tickets_count: 'higher',
  expiry_days: 'higher',
  refund_expiry_days: 'higher',
  max_referrals: 'higher',
  min_legs: 'lower',
  min_selections: 'lower',
  // multiplier
  wagering_requirement: 'lower',
  // odds
  boosted_odds: 'higher',
  min_odds: 'lower',
  min_odds_per_leg: 'lower',
} as const satisfies Partial<Record<keyof typeof FIELD_KIND, 'higher' | 'lower'>>;

export type DirectedField = keyof typeof DIRECTION;
export const DIRECTED_FIELDS = Object.keys(DIRECTION) as DirectedField[];

/**
 * The lowest value a "lower is better" field may take. Default: one unit above 0 when the best
 * competitor value is above 0, else 0 (only a competitor that states 0 leads to 0).
 */
const FLOOR: Partial<Record<DirectedField, number>> = {
  wagering_requirement: 1,
  min_odds: 1.01,
  min_odds_per_leg: 1.01,
  min_legs: 1,
  min_selections: 1,
};

/** The highest value a "higher is better" field may take. Default: none. */
const CAP: Partial<Record<DirectedField, number>> = {
  cashback_percent: 100,
  discount_percent: 100,
  rakeback_percent: 100,
  jackpot_share: 100,
};

const kindOf = (field: DirectedField): FieldKind => FIELD_KIND[field];

/** Values ordered from least to most generous for the player. */
function byGenerosity(field: DirectedField, values: readonly number[]): number[] {
  const sign = DIRECTION[field] === 'higher' ? 1 : -1;
  return [...values].sort((a, b) => sign * (a - b));
}

export function conservativeValue(field: DirectedField, values: readonly number[]): number {
  if (values.length === 0) throw new Error(`no competitor values for ${field}`);
  const ordered = byGenerosity(field, values);
  return ordered[Math.floor((ordered.length - 1) / 2)] as number;
}

export function bestValue(field: DirectedField, values: readonly number[]): number {
  if (values.length === 0) throw new Error(`no competitor values for ${field}`);
  const ordered = byGenerosity(field, values);
  return ordered[ordered.length - 1] as number;
}

/** In hundredths, so the arithmetic is exact for money (0.20), odds (1.50) and whole numbers. */
const toCents = (n: number): number => Math.round(n * 100);

/** The aggressive value, and the floor or cap that stopped it, if one did. */
export function aggressiveDetail(
  field: DirectedField,
  values: readonly number[],
): { readonly value: number; readonly best: number; readonly stoppedAt?: number } {
  const best = bestValue(field, values);
  const higher = DIRECTION[field] === 'higher';
  const whole = kindOf(field) === 'count' || Number.isInteger(best);
  const unit = whole ? 100 : 1;
  const cents = toCents(best);
  // 10% better, in the player's favour, on the unit grid.
  // Integer arithmetic: an exact quotient is never off by a rounding error before ceil or floor.
  let target = higher
    ? Math.ceil((cents * (100 + STEP_PERCENT)) / (100 * unit)) * unit
    : Math.floor((cents * (100 - STEP_PERCENT)) / (100 * unit)) * unit;
  // At least one unit better.
  target = higher ? Math.max(target, cents + unit) : Math.min(target, cents - unit);
  let limit: number | undefined;
  if (higher) {
    const cap = CAP[field];
    if (cap !== undefined && target > toCents(cap)) limit = toCents(cap);
    if (limit !== undefined) target = limit;
  } else {
    const fixed = FLOOR[field];
    const floor = fixed !== undefined ? toCents(fixed) : cents > 0 ? unit : 0;
    if (target < floor) {
      limit = floor;
      target = floor;
    }
  }
  // Never worse than the best competitor value (a best value at the floor or cap is matched).
  target = higher ? Math.max(target, cents) : Math.min(target, cents);
  return {
    value: target / 100,
    best,
    ...(limit !== undefined && target === limit && target !== cents
      ? { stoppedAt: limit / 100 }
      : {}),
  };
}

export function aggressiveValue(field: DirectedField, values: readonly number[]): number {
  return aggressiveDetail(field, values).value;
}

export function valueFor(
  stance: Stance,
  field: DirectedField,
  values: readonly number[],
): { readonly value: number; readonly rule: ValueRule } {
  return stance === 'conservative'
    ? { value: conservativeValue(field, values), rule: 'median' }
    : { value: aggressiveValue(field, values), rule: 'beat_best' };
}

export const otherStance = (stance: Stance): Stance =>
  stance === 'aggressive' ? 'conservative' : 'aggressive';
