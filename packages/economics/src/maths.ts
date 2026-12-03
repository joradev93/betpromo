/**
 * The simple public bonus model (spec §5.2). House edge `e = 1 − RTP`; contribution `c` is the
 * share of a bet that counts towards wagering, so counting 1 unit costs `1 / c` in stakes.
 */
import type { Vertical } from '@betpromo/domain';
import type { Assumption, EstimateContext, Range, RtpCategory } from './types.ts';

/** Typical RTP ranges (owner decision O1, 2026-12-03). */
export const RTP_RANGES: Readonly<Record<RtpCategory, Range>> = {
  slots: { low: 0.94, high: 0.97 },
  live: { low: 0.94, high: 0.995 },
};

/** Live casino uses the live / table range; every other product the slots range. */
export function categoryOf(vertical: Vertical): RtpCategory {
  return vertical === 'live_casino' ? 'live' : 'slots';
}

export function rtpOf(
  category: RtpCategory,
  context: EstimateContext,
): { readonly range: Range; readonly assumption: Assumption } {
  const set = context.rtp;
  if (set !== undefined) {
    const range = typeof set === 'number' ? { low: set, high: set } : set;
    return range.low === range.high
      ? { range, assumption: { id: 'rtp_exact', rtp: range.low } }
      : { range, assumption: { id: 'rtp_range', category, range } };
  }
  const range = RTP_RANGES[category];
  return { range, assumption: { id: 'rtp_range', category, range } };
}

/** The keys of a contribution map that name each category; any other key is not read. */
const CONTRIBUTION_KEYS: Readonly<Record<RtpCategory, readonly string[]>> = {
  slots: ['slots'],
  live: ['table_games', 'live_casino'],
};

/** The stated contribution for the category as a fraction, else 1 (assumed). */
export function contributionOf(
  component: { readonly game_contribution?: Readonly<Record<string, number>> },
  category: RtpCategory,
): { readonly c: number; readonly assumed: boolean } {
  const map = component.game_contribution ?? {};
  const key = CONTRIBUTION_KEYS[category].find((k) => map[k] !== undefined);
  const stated = key === undefined ? undefined : map[key];
  return stated === undefined ? { c: 1, assumed: true } : { c: stated / 100, assumed: false };
}

export type WageringBasis = 'bonus' | 'winnings' | 'deposit_and_bonus';

/**
 * What a bonus amount is worth after wagering: `amount × (1 − W·e/c)`, at least 0. On
 * `deposit_and_bonus` the deposit is wagered too and the player can lose it, down to −deposit.
 */
export function bonusValue(input: {
  readonly amount: number;
  readonly wagering: number;
  readonly basis: WageringBasis;
  readonly deposit?: number;
  readonly rtp: number;
  readonly c: number;
  readonly cap?: number;
}): number {
  const e = 1 - input.rtp;
  const lossPerUnit = (input.wagering * e) / input.c;
  const value =
    input.basis === 'deposit_and_bonus'
      ? Math.max(
          -(input.deposit ?? 0),
          input.amount - lossPerUnit * ((input.deposit ?? 0) + input.amount),
        )
      : Math.max(0, input.amount * (1 - lossPerUnit));
  return input.cap === undefined ? value : Math.min(value, input.cap);
}

/** The wagering at which the bonus is worth nothing on average. */
export function breakEven(input: {
  readonly rtp: number;
  readonly c: number;
  readonly basis: WageringBasis;
  readonly amount?: number;
  readonly deposit?: number;
}): number {
  const e = 1 - input.rtp;
  if (input.basis === 'deposit_and_bonus') {
    const amount = input.amount ?? 0;
    return (amount * input.c) / ((amount + (input.deposit ?? 0)) * e);
  }
  return input.c / e;
}

/** A figure at both ends of an RTP range, in order. */
export function over(range: Range, f: (rtp: number) => number): Range {
  const a = f(range.low);
  const b = f(range.high);
  return { low: Math.min(a, b), high: Math.max(a, b) };
}
