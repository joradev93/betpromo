/**
 * Field kinds (docs/02-promotion-taxonomy.html, decisions 17 and 26; shared catalogue since
 * gate G10, docs/logic-taxonomy.md).
 *
 * Field names are exactly the taxonomy's. Kinds follow the S01 plan, table D1
 * (ratified 2026-11-13). Every field name has exactly one kind, defined once in
 * FIELD_KIND, so a field shared by several types cannot drift between them.
 *
 * Owner-approved additions beyond the taxonomy are listed in docs/taxonomy-changes.md
 * (min_stake; max_stake, duration_days made common; choice_group; levels, which is
 * structural and lives in schema.ts).
 */
import type { FieldKind } from './field-kinds.ts';

/** Every component-level field name and its kind. */
export const FIELD_KIND = {
  // Common component fields
  wagering_requirement: 'multiplier',
  wagering_applies_to: 'wagering_applies_to',
  /** The deposit's own wagering, completed before the bonus is given (owner, 2026-12-03). */
  deposit_wagering_requirement: 'multiplier',
  game_contribution: 'contribution_map',
  is_wager_free: 'boolean',
  max_win: 'money',
  min_odds: 'odds',
  expiry_days: 'count',
  eligible_sports: 'text_list',
  eligible_games: 'text_list',
  recurrence: 'recurrence',
  recurrence_day: 'text',
  min_stake: 'money',
  max_stake: 'money',
  duration_days: 'count',
  choice_group: 'text',

  // percent
  match_percent: 'percent',
  cashback_percent: 'percent',
  boost_percent: 'percent',
  discount_percent: 'percent',
  rakeback_percent: 'percent',
  jackpot_share: 'percent',

  // money
  max_bonus: 'money',
  reward_amount: 'money',
  max_amount: 'money',
  prize_pool: 'money',
  entry_cost: 'money',
  bonus_value: 'money',
  max_payout: 'money',
  max_refund: 'money',
  max_stake_covered: 'money',
  spin_value: 'money',
  qualifying_stake: 'money',
  free_bet_amount: 'money',
  seed_amount: 'money',
  reward_value: 'money',
  min_deposit: 'money',
  play_value: 'money',
  keep_winnings_cap: 'money',
  current_value: 'money',
  ticket_value: 'money',

  // count
  spins_count: 'count',
  max_referrals: 'count',
  places_paid: 'count',
  winners_count: 'count',
  min_legs: 'count',
  legs_lost_covered: 'count',
  refund_expiry_days: 'count',
  min_selections: 'count',
  token_count: 'count',
  spins_per_day: 'count',
  seats_available: 'count',
  tickets_count: 'count',

  // odds
  boosted_odds: 'odds',
  original_odds: 'odds',
  min_odds_per_leg: 'odds',

  // boolean
  deposit_required: 'boolean',
  progress_visible: 'boolean',
  tier_dependent: 'boolean',
  dedicated_support: 'boolean',

  // payout form

  // recurrence
  frequency: 'recurrence',
  payout_frequency: 'recurrence',
  settlement_period: 'recurrence',
  qualifying_period: 'recurrence',

  // date
  draw_date: 'date',
  must_drop_by: 'date',

  // lists
  markets: 'text_list',
  tasks: 'text_list',
  tiers: 'text_list',
  days_active: 'text_list',

  // structured
  basis: 'cashback_basis',
  deposits_covered: 'deposit_tiers',
  boost_ladder: 'boost_ladder',
  reward_range: 'money_range',

  // text: everything else
  referrer_reward: 'text',
  referee_reward: 'text',
  conditions: 'text',
  points_system: 'text',
  rewards: 'text',
  earn_rate: 'text',
  scoring_mechanic: 'text',
  format: 'text',
  entry_mechanic: 'text',
  prize: 'text',
  reward: 'text',
  calendar_type: 'text',
  reward_pattern: 'text',
  method: 'text',
  time_window: 'text',
  boost_type: 'text',
  boost_value: 'text',
  linked_event: 'text',
  mechanic: 'text',
  sport: 'text',
  event: 'text',
  selection: 'text',
  trigger_condition: 'text',
  in_play_condition: 'text',
  bonus_type: 'text',
  applies_from: 'text',
  game_name: 'text',
  drop_mechanic: 'text',
  jackpot_type: 'text',
  qualifying_condition: 'text',
  trigger: 'text',
  time_limit: 'text',
  schedule: 'text',
  table_type: 'text',
  qualifying_hand: 'text',
  entry_condition: 'text',
  room: 'text',
} as const satisfies Record<string, FieldKind>;

export type FieldName = keyof typeof FIELD_KIND;

/**
 * The shared value-field catalogue (gate G10, docs/logic-taxonomy.md section 4): every field any
 * component may carry. The reward-form fields (payout_form, reward_form, bonus_form, refund_type)
 * were retired by G10: the reward form is a logic answer.
 */
export const COMPONENT_FIELD_NAMES = Object.keys(FIELD_KIND) as FieldName[];
export type ComponentFieldName = FieldName;
