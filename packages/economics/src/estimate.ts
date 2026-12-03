/**
 * One component priced (spec §5.3). Only stated terms are read: a missing term makes the component
 * "not calculable" and is named, never filled in (CLAUDE.md rule 2). Money stated only as free text
 * is not read either.
 */
import type { Component } from '@betpromo/domain';
import { rowOf } from '@betpromo/domain';
import type { WageringBasis } from './maths.ts';
import { bonusValue, breakEven, categoryOf, contributionOf, over, rtpOf } from './maths.ts';
import type {
  Assumption,
  Estimate,
  EstimateContext,
  Figure,
  FigureId,
  NotCalculableReason,
  Range,
} from './types.ts';

type Fields = Readonly<Record<string, unknown>>;

const num = (f: Fields, key: string): number | undefined =>
  typeof f[key] === 'number' ? f[key] : undefined;

const text = (f: Fields, key: string): boolean => typeof f[key] === 'string' && f[key] !== '';

function notCalculable(reason: NotCalculableReason, missing?: readonly string[]): Estimate {
  return missing === undefined
    ? { kind: 'not_calculable', reason }
    : { kind: 'not_calculable', reason, missing };
}

type Wagering =
  | { readonly kind: 'free' }
  | { readonly kind: 'not_stated' }
  | {
      readonly kind: 'wagered';
      readonly times: number;
      readonly basis: WageringBasis;
      readonly basisAssumed: boolean;
    };

/**
 * Forms that may carry wagering: when the terms state none, the value is only an upper bound.
 * Cash, prizes, tickets and points are paid out as they are unless the terms name a wagering.
 */
const WAGERED_FORMS = new Set(['bonus', 'free_spins', 'free_bet', 'mixed']);

function wageringOf(f: Fields, form: string): Wagering {
  if (f['is_wager_free'] === true || f['wagering_applies_to'] === 'none') return { kind: 'free' };
  const times = num(f, 'wagering_requirement');
  if (times !== undefined) {
    const stated = f['wagering_applies_to'] as WageringBasis | undefined;
    return {
      kind: 'wagered',
      times,
      basis: stated ?? 'bonus',
      basisAssumed: stated === undefined,
    };
  }
  // A stated basis with no multiple still says there is wagering: only an upper bound is known.
  if (f['wagering_applies_to'] !== undefined) return { kind: 'not_stated' };
  return WAGERED_FORMS.has(form) ? { kind: 'not_stated' } : { kind: 'free' };
}

interface Setup {
  readonly rtp: Range;
  readonly c: number;
  readonly wagering: Wagering;
  /** How many times the deposit is wagered before the bonus is given. */
  readonly depositWagering?: number;
  readonly assumptions: readonly Assumption[];
}

function setupOf(component: Component, context: EstimateContext): Setup | Estimate {
  const f = component as unknown as Fields;
  const category = categoryOf(component.vertical);
  const { range, assumption } = rtpOf(category, context);
  const wagering = wageringOf(f, component.logic.reward_form?.value ?? '');
  const assumptions: Assumption[] = [assumption];
  let c = 1;
  if (wagering.kind !== 'free') {
    const contribution = contributionOf(component, category);
    if (contribution.c === 0 && wagering.kind === 'wagered') {
      return notCalculable('no_contribution');
    }
    c = contribution.c;
    if (contribution.assumed) assumptions.push({ id: 'contribution_full' });
  }
  if (wagering.kind === 'wagered' && wagering.basisAssumed) {
    assumptions.push({ id: 'wagering_basis_assumed' });
  }
  if (wagering.kind === 'not_stated') assumptions.push({ id: 'wagering_not_stated' });
  const before = f['deposit_wagering_requirement'];
  const depositWagering = typeof before === 'number' && before > 0 ? before : undefined;
  if (depositWagering !== undefined) {
    assumptions.push({ id: 'deposit_wagering', times: depositWagering });
  }
  return {
    rtp: range,
    c,
    wagering,
    assumptions,
    ...(depositWagering === undefined ? {} : { depositWagering }),
  };
}

const isSetup = (s: Setup | Estimate): s is Setup => !('kind' in s);

/** The money a reward pays: a stated amount plus free spins at their face value. */
interface Reward {
  readonly amount: number;
  /** spins × spin value; the expected winnings are this × RTP. */
  readonly spinsFace: number;
  readonly deposit?: number;
}

/**
 * What a reward is worth to the player (= costs the operator) after wagering and caps. Where the
 * wagering reaches break-even the simple model gives 0 or less; that is not a cost of 0 (players who
 * win early still cash out), so it is never shown as a number (user test 6, 2026-12-03).
 */
function payout(id: FigureId, s: Setup, reward: Reward, cap: number | undefined): Figure {
  // The deposit wagered before the bonus: the player's expected loss on that turnover.
  const depositLoss = (rtp: number): number =>
    s.depositWagering === undefined || reward.deposit === undefined
      ? 0
      : (s.depositWagering * reward.deposit * (1 - rtp)) / s.c;
  const at = (rtp: number): number => {
    const winnings = reward.spinsFace * rtp;
    if (s.wagering.kind !== 'wagered') return reward.amount + winnings - depositLoss(rtp);
    const { times, basis } = s.wagering;
    const amountBasis = basis === 'winnings' ? 'bonus' : basis;
    return (
      (reward.amount > 0 || reward.deposit !== undefined
        ? bonusValue({
            amount: reward.amount,
            wagering: times,
            basis: amountBasis,
            ...(reward.deposit === undefined ? {} : { deposit: reward.deposit }),
            rtp,
            c: s.c,
          })
        : 0) +
      (winnings > 0
        ? bonusValue({ amount: winnings, wagering: times, basis: 'bonus', rtp, c: s.c })
        : 0) -
      depositLoss(rtp)
    );
  };
  const raw = over(s.rtp, at);
  const capped = cap !== undefined && raw.high > cap;
  const high = capped ? cap : raw.high;
  const low = Math.min(raw.low, high);

  if (s.wagering.kind === 'not_stated') {
    // Owner decision O0: the face value is only an upper bound.
    return {
      id,
      unit: 'money',
      range: { low: high, high },
      bound: 'up_to',
      note: 'wagering_not_stated',
    };
  }
  if (s.wagering.kind === 'wagered' && raw.high <= 0) {
    return { id, unit: 'money', range: { low: 0, high: 0 }, unreliable: true };
  }
  if (s.wagering.kind === 'wagered' && raw.low <= 0) {
    return {
      id,
      unit: 'money',
      range: { low: 0, high },
      bound: 'up_to',
      note: 'not_modelled',
    };
  }
  if (capped) {
    return { id, unit: 'money', range: { low, high }, bound: 'up_to', note: 'capped' };
  }
  return { id, unit: 'money', range: { low, high } };
}

function breakEvenFigure(s: Setup, reward?: Reward): Figure | undefined {
  if (s.wagering.kind === 'free' || s.c === 0) return undefined;
  const basis = s.wagering.kind === 'wagered' ? s.wagering.basis : 'bonus';
  const range = over(s.rtp, (rtp) =>
    breakEven({
      rtp,
      c: s.c,
      basis,
      ...(reward === undefined ? {} : { amount: reward.amount }),
      ...(reward?.deposit === undefined ? {} : { deposit: reward.deposit }),
    }),
  );
  return { id: 'break_even_wagering', unit: 'multiplier', range };
}

const money = (id: FigureId, n: number): Figure => ({
  id,
  unit: 'money',
  range: { low: n, high: n },
});

const divided = (f: Figure, id: FigureId, by: number): Figure => ({
  ...f,
  id,
  range: { low: f.range.low / by, high: f.range.high / by },
});

/**
 * The RTP matters only when something is wagered or spun; a cash pool or a wager-free amount does
 * not depend on it, so it does not claim that assumption.
 */
const estimate = (s: Setup, figures: readonly (Figure | undefined)[], spinsFace = 0): Estimate => ({
  kind: 'estimate',
  figures: figures.filter((x): x is Figure => x !== undefined),
  assumptions:
    s.wagering.kind === 'free' && spinsFace === 0
      ? s.assumptions.filter((a) => a.id !== 'rtp_range' && a.id !== 'rtp_exact')
      : s.assumptions,
});

/** The value of one spin, or of one free bet (casino free bets are spins on a named game). */
const perSpin = (f: Fields): number | undefined =>
  num(f, 'spin_value') ?? num(f, 'free_bet_amount');

/** Free spins at face value, or the missing spin value. */
function spinsOf(f: Fields): number | 'missing' {
  const count = num(f, 'spins_count');
  if (count === undefined) return 0;
  const value = perSpin(f);
  return value === undefined ? 'missing' : count * value;
}

const capOf = (f: Fields): number | undefined =>
  num(f, 'max_win') ?? num(f, 'keep_winnings_cap') ?? num(f, 'max_payout');

const amountOf = (f: Fields): number | undefined =>
  num(f, 'reward_amount') ?? num(f, 'bonus_value');

function depositOffer(f: Fields, s: Setup, spinsFace: number, context: EstimateContext): Estimate {
  const match = num(f, 'match_percent');
  const maxBonus = num(f, 'max_bonus');
  const minDeposit = num(f, 'min_deposit');
  const cap = capOf(f);
  if (match !== undefined && match > 0) {
    const scenarios: { id: FigureId; reward: Reward }[] = [];
    // The average deposit does not reach this level: a player who deposits it gets nothing here.
    const below =
      context.deposit !== undefined &&
      context.deposit > 0 &&
      minDeposit !== undefined &&
      context.deposit < minDeposit;
    if (minDeposit !== undefined) {
      const bonus = (minDeposit * match) / 100;
      scenarios.push({
        id: 'value_at_min_deposit',
        reward: {
          amount: maxBonus === undefined ? bonus : Math.min(bonus, maxBonus),
          spinsFace,
          deposit: minDeposit,
        },
      });
    }
    if (context.deposit !== undefined && context.deposit > 0 && !below) {
      const bonus = (context.deposit * match) / 100;
      scenarios.push({
        id: 'value_at_avg_deposit',
        reward: {
          amount: maxBonus === undefined ? bonus : Math.min(bonus, maxBonus),
          spinsFace,
          deposit: context.deposit,
        },
      });
    }
    if (maxBonus !== undefined) {
      scenarios.push({
        id: 'value_at_max_bonus',
        reward: { amount: maxBonus, spinsFace, deposit: (maxBonus * 100) / match },
      });
    }
    const last = scenarios.at(-1);
    if (last === undefined) {
      return notCalculable('missing_terms', ['max_bonus', 'min_deposit']);
    }
    return estimate(
      s,
      [
        maxBonus === undefined ? undefined : money('headline', maxBonus + spinsFace),
        ...scenarios.map((sc) => payout(sc.id, s, sc.reward, cap)),
        below
          ? {
              id: 'value_at_avg_deposit' as const,
              unit: 'money' as const,
              range: { low: 0, high: 0 },
              note: 'below_min_deposit' as const,
            }
          : undefined,
        breakEvenFigure(s, last.reward),
      ],
      spinsFace,
    );
  }
  const fixed = amountOf(f);
  if (fixed === undefined && spinsFace === 0) {
    return notCalculable('missing_terms', ['match_percent', 'max_bonus']);
  }
  const amount = fixed ?? 0;
  // The deposit's own wagering needs a deposit to price it: never priced as if it were none.
  if (
    ((s.wagering.kind === 'wagered' && s.wagering.basis === 'deposit_and_bonus') ||
      s.depositWagering !== undefined) &&
    minDeposit === undefined
  ) {
    return notCalculable('missing_terms', ['min_deposit']);
  }
  const reward: Reward = {
    amount,
    spinsFace,
    ...(minDeposit === undefined ? {} : { deposit: minDeposit }),
  };
  return estimate(
    s,
    [
      money('headline', amount + spinsFace),
      payout('value_per_player', s, reward, cap),
      breakEvenFigure(s, reward),
    ],
    spinsFace,
  );
}

function rewardPerPlayer(f: Fields, s: Setup, spinsFace: number, referral: boolean): Estimate {
  const amount = amountOf(f);
  if (amount === undefined && spinsFace === 0 && perSpin(f) !== undefined) {
    return notCalculable('missing_terms', ['spins_count']);
  }
  if (amount === undefined && spinsFace === 0) {
    if (referral && (text(f, 'referrer_reward') || text(f, 'referee_reward'))) {
      return notCalculable('free_text');
    }
    return notCalculable('missing_terms', ['reward_amount']);
  }
  const reward: Reward = { amount: amount ?? 0, spinsFace };
  return estimate(
    s,
    [
      money('headline', reward.amount + spinsFace),
      payout('value_per_player', s, reward, capOf(f)),
      breakEvenFigure(s, reward),
    ],
    spinsFace,
  );
}

function cashback(f: Fields, s: Setup): Estimate {
  const percent = num(f, 'cashback_percent');
  const missing = [
    ...(percent === undefined ? ['cashback_percent'] : []),
    ...(f['basis'] === undefined ? ['basis'] : []),
  ];
  if (percent === undefined || missing.length > 0) return notCalculable('missing_terms', missing);
  return estimate(s, [
    payout('value_per_100', s, { amount: percent, spinsFace: 0 }, undefined),
    breakEvenFigure(s),
  ]);
}

function prizePool(
  f: Fields,
  s: Setup,
  per: 'places_paid' | 'duration_days',
  context: EstimateContext,
): Estimate {
  const pool = num(f, 'prize_pool');
  if (pool === undefined) return notCalculable('missing_terms', ['prize_pool']);
  const total = payout('total_cost', s, { amount: pool, spinsFace: 0 }, undefined);
  const by = num(f, per);
  // Offers run for very different lengths of time: a cost per week makes pools comparable.
  const days = num(f, 'duration_days') ?? context.offerDays;
  return estimate(s, [
    total,
    by === undefined || by <= 0
      ? undefined
      : divided(total, per === 'places_paid' ? 'per_paid_place' : 'per_day', by),
    days === undefined || days < 1 ? undefined : divided(total, 'per_week', days / 7),
  ]);
}

function rewardRange(f: Fields): Estimate {
  const range = f['reward_range'] as { readonly min?: number; readonly max?: number } | undefined;
  if (range === undefined) return notCalculable('missing_terms', ['reward_range']);
  const { min, max } = range;
  const bounded = (n: number, bound?: 'up_to' | 'from'): Figure => ({
    id: 'reward_range',
    unit: 'money',
    range: { low: n, high: n },
    ...(bound === undefined ? {} : { bound }),
  });
  let figure: Figure;
  if (min !== undefined && max !== undefined) {
    figure = { id: 'reward_range', unit: 'money', range: { low: min, high: max } };
  } else if (max !== undefined) {
    figure = bounded(max, 'up_to');
  } else if (min !== undefined) {
    figure = bounded(min, 'from');
  } else {
    return notCalculable('missing_terms', ['reward_range']);
  }
  // The odds are not published, so no RTP or wagering applies: only the stated range is shown.
  return { kind: 'estimate', figures: [figure], assumptions: [] };
}

/** Price one component (a level's fields may be merged over it by the caller). */
export function estimateComponent(component: Component, context: EstimateContext = {}): Estimate {
  const row = rowOf(component.logic);
  if (row === 'missions') return notCalculable('completion_unknown');
  if (row === 'prize_draw' || row === 'loyalty') return notCalculable('free_text');
  const priced = new Set([
    'deposit_offer',
    'signup_reward',
    'refer_a_friend',
    'cashback',
    'ranked_competition',
    'random_drops',
    'instant_random_reward',
  ]);
  if (!priced.has(row)) return notCalculable('not_priced');

  const s = setupOf(component, context);
  if (!isSetup(s)) return s;
  const f = component as unknown as Fields;
  if (row === 'instant_random_reward') return rewardRange(f);
  if (row === 'cashback') return cashback(f, s);
  if (row === 'ranked_competition') return prizePool(f, s, 'places_paid', context);
  if (row === 'random_drops') return prizePool(f, s, 'duration_days', context);

  const spins = spinsOf(f);
  if (spins === 'missing') return notCalculable('missing_terms', ['spin_value']);
  if (row === 'deposit_offer') return depositOffer(f, s, spins, context);
  return rewardPerPlayer(f, s, spins, row === 'refer_a_friend');
}
