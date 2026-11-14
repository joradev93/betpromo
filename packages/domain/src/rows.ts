/**
 * Comparison rows (gate G10, docs/logic-taxonomy.md section 3): the first rule whose conditions
 * all hold names the row. Components in the same row are compared side by side, whatever each
 * operator calls them. Changing this table is a ratified taxonomy change.
 */
import type { FieldName } from './fields.ts';
import type { LogicAnswers, LogicQuestion, LogicValue } from './logic.ts';
import { LOGIC_QUESTION_NAMES } from './logic.ts';

export interface RowRule {
  readonly id: RuleRowId;
  readonly name: string;
  readonly when: { readonly [Q in LogicQuestion]?: readonly LogicValue<Q>[] };
  /** Value fields the comparison table shows for this row; the reward form is always shown. */
  readonly columns: readonly FieldName[];
}

export const ROWS = [
  {
    id: 'odds_boost',
    name: 'Odds boost on a selection',
    when: { effect: ['better_odds'] },
    columns: ['boost_percent', 'boosted_odds', 'original_odds', 'max_stake', 'selection', 'sport'],
  },
  {
    id: 'acca_winnings_boost',
    name: 'Accumulator winnings boost',
    when: { effect: ['extra_winnings'], attaches_to: ['accumulator'] },
    columns: ['boost_ladder', 'boost_percent', 'min_legs', 'min_odds', 'max_amount'],
  },
  {
    id: 'bet_builder_boost',
    name: 'Bet builder boost',
    when: { effect: ['extra_winnings'], attaches_to: ['bet_builder'] },
    columns: ['boost_percent', 'min_selections', 'min_odds', 'max_amount'],
  },
  {
    id: 'profit_boost',
    name: 'Profit boost the customer applies',
    when: { effect: ['extra_winnings'], attaches_to: ['customer_bet'] },
    columns: ['boost_percent', 'token_count', 'max_stake', 'min_odds'],
  },
  {
    id: 'paid_as_winner_on_event',
    name: 'Bet paid as winner on a match event',
    when: { effect: ['paid_as_winner'], earned_when: ['match_event'] },
    columns: ['trigger_condition', 'sport', 'max_stake'],
  },
  {
    id: 'stake_back_on_event',
    name: 'Stake back on a match event',
    when: { effect: ['stake_back'], earned_when: ['match_event'] },
    columns: ['trigger_condition', 'sport', 'max_refund', 'min_stake'],
  },
  {
    id: 'acca_loss_refund',
    name: 'Accumulator loss refund',
    when: { effect: ['stake_back'], earned_when: ['bet_loses'], attaches_to: ['accumulator'] },
    columns: ['min_legs', 'legs_lost_covered', 'max_refund', 'min_odds', 'min_stake'],
  },
  {
    id: 'bet_loss_refund',
    name: 'Bet refund on loss',
    when: { effect: ['stake_back'], earned_when: ['bet_loses'] },
    columns: ['max_stake_covered', 'max_refund', 'min_odds', 'expiry_days'],
  },
  {
    id: 'bet_and_get',
    name: 'Bet and get',
    when: { earned_when: ['any_result'], attaches_to: ['single_bet', 'accumulator', 'any_bet'] },
    columns: [
      'cashback_percent',
      'max_amount',
      'basis',
      'qualifying_stake',
      'reward_amount',
      'min_odds',
      'expiry_days',
    ],
  },
  {
    id: 'cashback',
    name: 'Cashback over a period',
    when: { effect: ['share_back'] },
    columns: ['cashback_percent', 'max_amount', 'basis', 'settlement_period', 'recurrence'],
  },
  {
    id: 'deposit_offer',
    name: 'Deposit offer',
    when: { attaches_to: ['deposit'], effect: ['deposit_match', 'reward'] },
    columns: [
      'match_percent',
      'max_bonus',
      'deposits_covered',
      'spins_count',
      'min_deposit',
      'wagering_requirement',
    ],
  },
  {
    id: 'signup_reward',
    name: 'Reward for signing up',
    when: { attaches_to: ['registration'], effect: ['reward'] },
    columns: ['reward_amount', 'spins_count', 'wagering_requirement', 'expiry_days'],
  },
  {
    id: 'ranked_competition',
    name: 'Ranked competition',
    when: { earned_when: ['rank'] },
    columns: ['prize_pool', 'places_paid', 'scoring_mechanic', 'entry_cost', 'recurrence'],
  },
  {
    id: 'random_drops',
    name: 'Random prizes during play',
    when: { earned_when: ['random_in_play'] },
    columns: ['prize_pool', 'min_stake', 'drop_mechanic', 'duration_days'],
  },
  {
    id: 'instant_random_reward',
    name: 'Instant random reward (wheel, box, pick)',
    when: { earned_when: ['random_pick'] },
    columns: ['reward_range', 'mechanic', 'recurrence'],
  },
  {
    id: 'prize_draw',
    name: 'Prize draw',
    when: { earned_when: ['draw'] },
    columns: ['prize', 'draw_date', 'winners_count', 'entry_mechanic'],
  },
  {
    id: 'missions',
    name: 'Missions',
    when: { earned_when: ['tasks'] },
    columns: ['tasks', 'reward', 'duration_days'],
  },
  {
    id: 'loyalty',
    name: 'Loyalty levels and points',
    when: { earned_when: ['level'] },
    columns: ['tiers', 'points_system', 'earn_rate', 'rewards'],
  },
  {
    id: 'refer_a_friend',
    name: 'Refer a friend',
    when: { attaches_to: ['referral'] },
    columns: ['referrer_reward', 'referee_reward', 'max_referrals'],
  },
  {
    id: 'free_entry_games',
    name: 'Free-entry games with prizes',
    when: { attaches_to: ['free_entry'] },
    columns: ['prize_pool', 'schedule', 'room'],
  },
] as const satisfies readonly {
  readonly id: string;
  readonly name: string;
  readonly when: { readonly [Q in LogicQuestion]?: readonly LogicValue<Q>[] };
  readonly columns: readonly FieldName[];
}[];

export type RuleRowId = (typeof ROWS)[number]['id'];
export type RowId = RuleRowId | 'unclassified' | 'no_matching_row';

export const ROW_NAMES: Readonly<Record<RowId, string>> = {
  ...(Object.fromEntries(ROWS.map((r) => [r.id, r.name])) as Record<RuleRowId, string>),
  unclassified: 'Not enough information',
  no_matching_row: 'Logic not in the table yet',
};

function holds(rule: RowRule, logic: LogicAnswers): boolean {
  return LOGIC_QUESTION_NAMES.every((q) => {
    const allowed = rule.when[q] as readonly string[] | undefined;
    if (allowed === undefined) return true;
    const answer = logic[q];
    return answer !== undefined && allowed.includes(answer.value);
  });
}

/** The comparison row of a component, computed from its answers only. */
export function rowOf(logic: LogicAnswers): RowId {
  const rule = (ROWS as readonly RowRule[]).find((r) => holds(r, logic));
  if (rule !== undefined) return rule.id;
  const allAnswered = LOGIC_QUESTION_NAMES.every((q) => logic[q] !== undefined);
  return allAnswered ? 'no_matching_row' : 'unclassified';
}

/** A component whose logic the page does not state needs the promotion's own page. */
export function needsItemPage(row: RowId): boolean {
  return row === 'unclassified';
}
