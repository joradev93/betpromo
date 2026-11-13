/**
 * Field tables (docs/02-promotion-taxonomy.html, decisions 17 and 26).
 *
 * Field names are exactly the taxonomy's. Kinds follow the S01 plan, table D1
 * (ratified 2026-11-13). Every field name has exactly one kind, defined once in
 * FIELD_KIND, so a field shared by several types cannot drift between them.
 *
 * Owner-approved additions beyond the taxonomy are listed in docs/taxonomy-changes.md
 * (min_stake; max_stake, duration_days made common; choice_group; levels, which is
 * structural and lives in schema.ts).
 */
import type { PromotionType } from './catalogue.ts';
import type { FieldKind } from './field-kinds.ts';

/** Every component-level field name and its kind. */
export const FIELD_KIND = {
  // Common component fields
  wagering_requirement: 'multiplier',
  wagering_applies_to: 'wagering_applies_to',
  game_contribution: 'contribution_map',
  is_wager_free: 'boolean',
  max_win: 'money',
  min_odds: 'odds',
  expiry_days: 'count',
  eligible_sports: 'text_list',
  eligible_games: 'text_list',
  recurrence: 'recurrence',
  recurrence_day: 'text',
  payout_form: 'payout_form',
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
  reward_form: 'payout_form',
  bonus_form: 'payout_form',
  refund_type: 'payout_form',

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
 * Taxonomy "Common fields" that sit on the component, not the promotion (decision 26),
 * plus the owner-approved additions (docs/taxonomy-changes.md).
 */
export const COMMON_COMPONENT_FIELD_NAMES = [
  'wagering_requirement',
  'wagering_applies_to',
  'game_contribution',
  'is_wager_free',
  'max_win',
  'min_odds',
  'expiry_days',
  'eligible_sports',
  'eligible_games',
  'recurrence',
  'recurrence_day',
  'payout_form',
  'min_stake',
  'max_stake',
  'duration_days',
  'choice_group',
] as const satisfies readonly FieldName[];
export type CommonFieldName = (typeof COMMON_COMPONENT_FIELD_NAMES)[number];

/** Each type's own fields, exactly as its taxonomy row. */
export const TYPE_FIELD_NAMES = {
  // Cross-vertical
  welcome_bonus: ['match_percent', 'max_bonus', 'deposits_covered'],
  no_deposit_bonus: ['reward_amount', 'spins_count', 'reward_form'],
  reload_bonus: ['match_percent', 'max_bonus', 'frequency'],
  cashback: ['cashback_percent', 'max_amount', 'basis', 'settlement_period'],
  refer_a_friend: ['referrer_reward', 'referee_reward', 'conditions', 'max_referrals'],
  loyalty_vip: ['points_system', 'tiers', 'rewards', 'earn_rate'],
  leaderboard: ['scoring_mechanic', 'prize_pool', 'duration_days', 'places_paid'],
  tournament: ['format', 'prize_pool', 'entry_cost', 'duration_days', 'places_paid'],
  prize_draw: ['entry_mechanic', 'prize', 'draw_date', 'winners_count'],
  missions_challenges: ['tasks', 'reward', 'duration_days', 'progress_visible'],
  calendar_promo: ['calendar_type', 'duration_days', 'reward_pattern'],
  payment_method_bonus: ['method', 'bonus_value', 'bonus_form'],
  happy_hour: ['time_window', 'boost_type', 'boost_value', 'days_active'],
  birthday_bonus: ['reward', 'conditions', 'tier_dependent'],
  event_promotion: ['linked_event', 'mechanic', 'duration_days'],

  // Sports
  boosted_odds: ['boosted_odds', 'original_odds', 'sport', 'event', 'selection', 'max_stake'],
  acca_boost: ['min_legs', 'boost_percent', 'min_odds_per_leg', 'max_payout', 'boost_ladder'],
  acca_insurance: ['min_legs', 'refund_type', 'legs_lost_covered', 'max_refund'],
  risk_free_bet: ['max_stake_covered', 'refund_type', 'refund_expiry_days'],
  money_back_special: ['trigger_condition', 'refund_type', 'max_refund', 'sport'],
  early_payout: ['trigger_condition', 'sport', 'markets'],
  bet_builder_boost: ['min_selections', 'boost_percent', 'max_payout'],
  live_bet_bonus: ['in_play_condition', 'bonus_type', 'sport'],
  best_odds_guaranteed: ['markets', 'applies_from', 'max_stake'],
  free_bet_club: ['qualifying_stake', 'free_bet_amount', 'qualifying_period', 'frequency'],
  profit_boost_token: ['boost_percent', 'max_stake', 'token_count', 'expiry_days'],

  // Casino
  free_spins: ['spins_count', 'spin_value', 'eligible_games', 'deposit_required', 'spins_per_day'],
  deposit_match_spins: ['match_percent', 'max_bonus', 'spins_count', 'spin_value'],
  wager_free_reward: ['reward_form', 'reward_value', 'spins_count'],
  featured_game: ['game_name', 'mechanic', 'boost_value', 'duration_days'],
  prize_drops: [
    'drop_mechanic',
    'prize_pool',
    'qualifying_stake',
    'duration_days',
    'eligible_games',
  ],
  jackpot_promo: ['jackpot_type', 'seed_amount', 'qualifying_condition', 'must_drop_by'],
  mystery_reward: ['mechanic', 'trigger', 'reward_range'],
  bonus_buy_offer: ['game_name', 'mechanic', 'discount_percent'],
  high_roller_bonus: ['min_deposit', 'match_percent', 'max_bonus', 'dedicated_support'],
  free_play: ['play_value', 'time_limit', 'keep_winnings_cap'],

  // Live casino
  game_show_promo: ['game_name', 'mechanic', 'prize', 'schedule'],
  live_table_promo: ['table_type', 'mechanic', 'prize', 'qualifying_hand'],

  // Poker
  rakeback: ['rakeback_percent', 'payout_frequency', 'tier_dependent'],
  freeroll: ['prize_pool', 'entry_condition', 'schedule', 'seats_available'],
  bad_beat_jackpot: ['qualifying_hand', 'jackpot_share', 'current_value'],

  // Bingo
  free_bingo_tickets: ['tickets_count', 'room', 'schedule', 'ticket_value'],
  bingo_room_promo: ['room', 'mechanic', 'prize', 'schedule'],
} as const satisfies Record<PromotionType, readonly FieldName[]>;

const withKinds = (names: readonly FieldName[]): Readonly<Record<string, FieldKind>> =>
  Object.fromEntries(names.map((n) => [n, FIELD_KIND[n]]));

export const COMMON_COMPONENT_FIELDS: Readonly<Record<string, FieldKind>> = withKinds(
  COMMON_COMPONENT_FIELD_NAMES,
);

export const TYPE_FIELDS = Object.fromEntries(
  Object.entries(TYPE_FIELD_NAMES).map(([type, names]) => [type, withKinds(names)]),
) as Readonly<Record<PromotionType, Readonly<Record<string, FieldKind>>>>;
