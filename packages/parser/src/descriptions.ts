/**
 * One-line definitions of the 43 types for the model, based on the notes in
 * docs/02-promotion-taxonomy.html (the type catalogue) and the corpus drafting rules in
 * fixtures/PROVENANCE.md. Part of the cached instructions: a change here marks recordings stale.
 */
import type { PromotionType } from '@betpromo/domain';

export const TYPE_DESCRIPTIONS: Readonly<Record<PromotionType, string>> = {
  // Cross-vertical
  welcome_bonus:
    'a bonus for new customers when they sign up or make their first deposit(s); deposits_covered holds "100% first, 50% second"',
  no_deposit_bonus: 'a reward without any deposit (cash, bonus, free bet or spins)',
  reload_bonus: 'a recurring deposit match for existing customers',
  cashback:
    'money back as a share of losses, deposits or stakes; basis net_loss, deposit or stake ("first bet refunded or doubled win or lose" is basis stake)',
  refer_a_friend: 'a reward for bringing in a new customer',
  loyalty_vip: 'a loyalty or VIP programme with tiers, points and rewards',
  leaderboard:
    'players ranked by their activity (points, wins, multipliers) and paid by place; no entry fee, no elimination',
  tournament:
    'a competition with an entry and a defined format (slot tournaments, poker events, series), usually with a prize pool',
  prize_draw:
    'a raffle: entries or tickets, then prizes drawn (often physical: a car, a phone, a trip)',
  missions_challenges: 'a set of tasks or objectives to complete for a reward',
  calendar_promo: 'an advent or daily-reward calendar',
  payment_method_bonus: 'extra for depositing with a specific payment method',
  happy_hour: 'a boost during a stated time window',
  birthday_bonus: 'a reward on the customer’s birthday',
  event_promotion:
    'a promotion tied to a named event (a match, a tournament, a provider network event)',
  // Sports
  boosted_odds: 'an enhanced price on a specific selection the operator picks',
  acca_boost: 'extra winnings on accumulators (multiples) that grow with the number of legs',
  acca_insurance: 'money back or a free bet when an accumulator loses by one leg or more',
  risk_free_bet: 'the first bet refunded if it loses',
  money_back_special:
    'a refund, or the bet paid, when a stated event in the match happens (a bore draw, a player subbed, a substitute scores, a lead lost)',
  early_payout: 'a bet paid out as won early when a stated condition is met (a two-goal lead)',
  bet_builder_boost: 'a boost on same-game multiples (bet builder)',
  live_bet_bonus: 'a bonus triggered by something happening during in-play betting',
  best_odds_guaranteed: 'paid at the better of the taken price and the starting price',
  free_bet_club: 'a recurring free bet for staking a stated amount each period',
  profit_boost_token: 'tokens that boost the profit of a bet the customer chooses',
  // Casino
  free_spins: 'free spins on slot games',
  deposit_match_spins: 'a deposit match that comes with spins carrying their own terms',
  wager_free_reward: 'a reward with no wagering requirement at all',
  featured_game: 'a game of the day or week with boosted rewards on one title',
  prize_drops: 'random or timed prizes dropped while playing, often a provider network campaign',
  jackpot_promo: 'a jackpot promotion (must-drop-by, progressive)',
  mystery_reward: 'a wheel, mystery box or scratch card: the reward is a range, not a value',
  bonus_buy_offer: 'a discount on buying a slot’s bonus feature',
  high_roller_bonus: 'a bonus for large deposits, where the qualifying threshold is the point',
  free_play: 'house money to play for a fixed time window',
  // Live casino
  game_show_promo: 'a promotion on live game shows (Crazy Time, Monopoly Live and similar)',
  live_table_promo:
    'lucky-card or hand-based rewards at live blackjack, roulette or baccarat tables',
  // Poker
  rakeback: 'a share of the rake paid back to poker players',
  freeroll: 'a free-entry poker tournament with a real prize pool',
  bad_beat_jackpot: 'a payout for losing a poker hand with a very strong hand',
  // Bingo
  free_bingo_tickets: 'free bingo tickets',
  bingo_room_promo: 'a bingo room’s own promotion: room jackpots, guaranteed games, free sessions',
};
