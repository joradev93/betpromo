/**
 * What the money layer returns (S10i, docs/superpowers/specs/2026-12-03-money-layer-design.md §5.4).
 * Figures are ranges over an RTP assumption; every assumption a figure used travels with it.
 */

/** Which typical RTP range applies: chosen by the component's product, never by game names. */
export type RtpCategory = 'slots' | 'live';

/** A closed range, `low <= high`. Equal ends mean one value. */
export interface Range {
  readonly low: number;
  readonly high: number;
}

/** What the caller knows about one deposit level. */
export interface LevelContext {
  readonly deposit?: number;
  readonly reach?: number;
}

/** What the caller knows beyond the promotion. */
export interface EstimateContext {
  /**
   * The RTP (0..1) for every component, one value or a range the manager sets; replaces the typical
   * range of the product.
   */
  readonly rtp?: number | Range;
  /** The operator's average first deposit ("what if"): a deposit match is also priced at it. */
  readonly deposit?: number;
  /**
   * Per deposit level, by its order (user test 7): the average deposit at that level (else
   * `deposit`) and the share of players who make it, 0..1 (else everyone).
   */
  readonly levels?: readonly (LevelContext | undefined)[];
  /** How many days the offer runs, from its dates; gives a cost per week to prize pools. */
  readonly offerDays?: number;
}

/** Which deposit a total over deposit levels prices each level at. */
export type DepositBasis = 'avg_deposit' | 'max_bonus' | 'min_deposit' | 'mixed' | 'stated';

export type Assumption =
  | { readonly id: 'rtp_range'; readonly category: RtpCategory; readonly range: Range }
  | { readonly id: 'rtp_exact'; readonly rtp: number }
  /** No contribution stated for these games: every bet counts in full. */
  | { readonly id: 'contribution_full' }
  /** Wagering stated, its basis not: counted on the bonus. */
  | { readonly id: 'wagering_basis_assumed' }
  /** No wagering stated: the face value is an upper bound (owner decision O0). */
  | { readonly id: 'wagering_not_stated' }
  /**
   * A total over deposit levels or tiers: the player makes every deposit, each priced `at` the
   * average deposit, the full bonus or the minimum deposit ('mixed': full bonus where a maximum is
   * stated, the minimum deposit elsewhere; 'stated': each level's stated reward).
   */
  | {
      readonly id: 'every_deposit';
      readonly at: DepositBasis;
      /** Each level counted only for the share of players who make it. */
      readonly shares?: true;
    }
  /**
   * The deposit is wagered `times` before the bonus is given: what the player loses on average
   * doing so is taken off the bonus's value (field `deposit_wagering_requirement`).
   */
  | { readonly id: 'deposit_wagering'; readonly times: number }
  /** A total over the stated place prizes. */
  | { readonly id: 'stated_prizes' };

export type FigureId =
  | 'headline'
  | 'value_per_player'
  | 'value_at_min_deposit'
  | 'value_at_avg_deposit'
  | 'value_at_max_bonus'
  | 'break_even_wagering'
  | 'value_per_100'
  | 'total_cost'
  | 'per_paid_place'
  | 'per_day'
  | 'per_week'
  | 'reward_range';

export interface Figure {
  readonly id: FigureId;
  readonly unit: 'money' | 'multiplier';
  readonly range: Range;
  /** `up_to`: an upper bound; `from`: only a minimum. `note` says why it is a bound. */
  readonly bound?: 'up_to' | 'from';
  /**
   * Why the value is an upper bound: no wagering stated (O0), the max win caps it, or the wagering
   * reaches break-even at the lower RTP, where the simple model cannot price it.
   */
  /** `below_min_deposit`: the average deposit does not reach this level; nothing is paid. */
  readonly note?: 'wagering_not_stated' | 'capped' | 'not_modelled' | 'below_min_deposit';
  /**
   * The wagering reaches break-even across the whole RTP range. The simple model would say 0, but
   * players who win early still cost something (user test 6): no number is given.
   */
  readonly unreliable?: true;
}

export type NotCalculableReason =
  | 'missing_terms'
  | 'odds_unknown'
  | 'completion_unknown'
  | 'free_text'
  | 'no_contribution'
  | 'not_priced';

export type Estimate =
  | {
      readonly kind: 'estimate';
      readonly figures: readonly Figure[];
      readonly assumptions: readonly Assumption[];
    }
  | {
      readonly kind: 'not_calculable';
      readonly reason: NotCalculableReason;
      /** The terms that would make it calculable, by field name. */
      readonly missing?: readonly string[];
    };
