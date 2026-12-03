/**
 * The words the web app shows for the four logic answers (owner request, 2026-12-03). The stored
 * values and the shared labels in `@betpromo/alert/format` stay as they are: the email and the
 * model context keep them. Here they read as a promotions manager says them — "Qualifying
 * activity" (UKGC's own term), "bonus type", "cashback" — instead of the taxonomy's names. Every
 * other field falls through to the shared labels.
 */
// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { fieldLabel as sharedLabel, valueText as sharedValue } from '@betpromo/alert/format';

const LABEL: Readonly<Record<string, string>> = {
  'logic.attaches_to': 'Qualifying activity',
  'logic.earned_when': 'Awarded when',
  'logic.effect': 'Bonus type',
  'logic.reward_form': 'Paid as',
  // User test 8: "Choice group A" was not explained.
  choice_group: 'Player picks one',
};

const VALUE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'logic.attaches_to': {
    deposit: 'deposit',
    registration: 'sign-up',
    play: 'playing over a period',
    referral: 'referring a friend',
    free_entry: 'free entry',
    single_bet: 'single bet',
    accumulator: 'accumulator',
    any_bet: 'any bet',
    bet_builder: 'bet builder',
    selection: 'selected market',
    customer_bet: 'bet of the player’s choice',
  },
  'logic.earned_when': {
    any_result: 'on qualifying',
    bet_wins: 'the bet wins',
    bet_loses: 'the bet loses',
    match_event: 'a match event happens',
    rank: 'leaderboard place',
    random_in_play: 'random drop',
    random_pick: 'spin, box or pick',
    draw: 'prize draw',
    tasks: 'missions completed',
    level: 'loyalty level reached',
  },
  'logic.effect': {
    deposit_match: 'deposit match',
    share_back: 'cashback',
    reward: 'fixed reward',
    stake_back: 'stake refund',
    better_odds: 'odds boost',
    extra_winnings: 'winnings boost',
    paid_as_winner: 'paid as a winner',
  },
  'logic.reward_form': {
    cash: 'cash',
    bonus: 'bonus money',
    free_bet: 'free bets',
    free_spins: 'free spins',
    tickets: 'tickets',
    prize: 'prize',
    points: 'points',
    mixed: 'several forms',
  },
};

export function fieldLabel(field: string): string {
  return LABEL[field] ?? sharedLabel(field);
}

export function valueText(field: string, value: unknown, currency?: string): string {
  if (field === 'choice_group') return `of the parts marked ${String(value)}`;
  const word = VALUE[field]?.[String(value)];
  return word ?? sharedValue(field, value, currency);
}
