import { describe, expect, it } from 'vitest';
import type { LogicAnswers } from './logic.ts';
import type { RowId } from './rows.ts';
import { ROWS, ROW_NAMES, needsItemPage, rowOf } from './rows.ts';

/** An answer with placeholder evidence: rowOf reads only the value. */
const a = <V extends string>(value: V) => ({ value, evidence: 'e' });

/**
 * The 44 spike cases (docs/superpowers/specs/2026-11-14-logic-spike-cases.md), with the owner's
 * decision that a deposit match and a fixed reward for a deposit share one row.
 */
const SPIKE_CASES: readonly (readonly [string, LogicAnswers, RowId])[] = [
  [
    'totogaming.am: Կոմբի Բուսթ [Combi Boost]',
    {
      attaches_to: a('accumulator'),
      earned_when: a('bet_wins'),
      effect: a('extra_winnings'),
      reward_form: a('bonus'),
    },
    'acca_winnings_boost',
  ],
  [
    'vbet.am: ՄԻՆՉԵՎ 100% ԷՔՍՊՐԵՍ ԲՈՆՈւՍ [Up to 100% Express Bonus]',
    { attaches_to: a('accumulator'), effect: a('extra_winnings'), reward_form: a('bonus') },
    'acca_winnings_boost',
  ],
  [
    'vbet.com: GET UP TO 100% EXTRA CASH FOR MULTIPLE BETS',
    { attaches_to: a('accumulator'), effect: a('extra_winnings'), reward_form: a('cash') },
    'acca_winnings_boost',
  ],
  [
    'daznbet.fr: MULTIBOOST',
    {
      attaches_to: a('accumulator'),
      earned_when: a('bet_wins'),
      effect: a('extra_winnings'),
      reward_form: a('cash'),
    },
    'acca_winnings_boost',
  ],
  [
    'vbet.com: UP TO 100% MULTIPLE INSURANCE',
    {
      attaches_to: a('accumulator'),
      earned_when: a('bet_loses'),
      effect: a('stake_back'),
      reward_form: a('free_bet'),
    },
    'acca_loss_refund',
  ],
  [
    'vbet.com: UP TO 100% MONEY BACK ON MULTIPLES',
    { attaches_to: a('accumulator'), earned_when: a('bet_loses'), effect: a('stake_back') },
    'acca_loss_refund',
  ],
  [
    'stake.com: Stream Fighters 5 Refund',
    {
      attaches_to: a('single_bet'),
      earned_when: a('bet_loses'),
      effect: a('stake_back'),
      reward_form: a('bonus'),
    },
    'bet_loss_refund',
  ],
  [
    'adjarabet.am: Turbo Start',
    {
      attaches_to: a('single_bet'),
      earned_when: a('any_result'),
      effect: a('reward'),
      reward_form: a('free_bet'),
    },
    'bet_and_get',
  ],
  [
    'daznbet.fr: Ton 1er pari doublé',
    {
      attaches_to: a('single_bet'),
      earned_when: a('any_result'),
      effect: a('reward'),
      reward_form: a('free_bet'),
    },
    'bet_and_get',
  ],
  [
    'stake.com: NFL - 3rd Quarter Lead Refund',
    { attaches_to: a('single_bet'), earned_when: a('match_event'), effect: a('stake_back') },
    'stake_back_on_event',
  ],
  [
    'daznbet.fr: ASSURANCE BUTEUR',
    { attaches_to: a('single_bet'), earned_when: a('match_event'), effect: a('paid_as_winner') },
    'paid_as_winner_on_event',
  ],
  [
    'daznbet.fr: GARANTIE PLUS',
    { attaches_to: a('single_bet'), earned_when: a('match_event'), effect: a('paid_as_winner') },
    'paid_as_winner_on_event',
  ],
  ['vbet.com: 2 GOALS AHEAD', { earned_when: a('match_event') }, 'unclassified'],
  ['vbet.com: SUB-ON | NEW IN SPORTS', {}, 'unclassified'],
  [
    'stake.com: LoL Worlds - Odds Boost',
    { attaches_to: a('selection'), effect: a('better_odds') },
    'odds_boost',
  ],
  [
    'stake.com: RO-KO Special - Odds Boost',
    { attaches_to: a('selection'), effect: a('better_odds') },
    'odds_boost',
  ],
  ['vbet.com: PROFIT BOOSTER', { effect: a('extra_winnings') }, 'unclassified'],
  [
    'totogaming.am: Cashback Sport',
    { attaches_to: a('play'), earned_when: a('bet_loses'), effect: a('share_back') },
    'cashback',
  ],
  [
    'vbet.com: 7% WEEKLY CASHBACK LIVE CASINO',
    { attaches_to: a('play'), effect: a('share_back') },
    'cashback',
  ],
  ['vbet.com: 15% DAILY CASHBACK', { effect: a('share_back') }, 'cashback'],
  [
    'totogaming.am: Էքսպրես Քեշբեք | Բոնուս [Express Cashback | Bonus]',
    { attaches_to: a('accumulator'), effect: a('share_back') },
    'cashback',
  ],
  [
    'totogaming.am: ԲՈՆՈՒՍ ԴԵՊՈԶԻՏԻՑ [Bonus from deposit] (item page)',
    {
      attaches_to: a('deposit'),
      earned_when: a('any_result'),
      effect: a('deposit_match'),
      reward_form: a('bonus'),
    },
    'deposit_offer',
  ],
  [
    'vbet.com: 100% CASINO WELCOME BONUS UP TO €250',
    {
      attaches_to: a('deposit'),
      earned_when: a('any_result'),
      effect: a('deposit_match'),
      reward_form: a('bonus'),
    },
    'deposit_offer',
  ],
  [
    'meccabingo.com: Welcome Offer: 50 Free Spins',
    {
      attaches_to: a('deposit'),
      earned_when: a('any_result'),
      effect: a('reward'),
      reward_form: a('free_spins'),
    },
    'deposit_offer',
  ],
  ['vbet.com: 20 + 1 SPINS', { effect: a('reward'), reward_form: a('free_spins') }, 'unclassified'],
  [
    'totogaming.am: Սպորտային բոնուս [Sports bonus] 5,000 free bet',
    {
      attaches_to: a('registration'),
      earned_when: a('any_result'),
      effect: a('reward'),
      reward_form: a('free_bet'),
    },
    'signup_reward',
  ],
  [
    "stake.com: Stake's Daily Races",
    { attaches_to: a('play'), earned_when: a('rank'), effect: a('reward'), reward_form: a('cash') },
    'ranked_competition',
  ],
  [
    'meccabingo.com: Lucky Rush',
    { attaches_to: a('play'), earned_when: a('rank'), effect: a('reward'), reward_form: a('cash') },
    'ranked_competition',
  ],
  [
    'stake.com: Jacked Poker Series',
    { attaches_to: a('play'), earned_when: a('rank'), effect: a('reward'), reward_form: a('cash') },
    'ranked_competition',
  ],
  [
    'vbet.com: MONTHLY DICE | FREEROLL & BUY-IN',
    { attaches_to: a('play'), earned_when: a('rank'), effect: a('reward'), reward_form: a('cash') },
    'ranked_competition',
  ],
  [
    'totogaming.am: ՍԼՈԹ ՄՐՑԱՇԱՐ [Slot tournament]',
    { attaches_to: a('play'), earned_when: a('rank') },
    'ranked_competition',
  ],
  [
    'adjarabet.am: Big League: Weekly Leaderboard',
    { attaches_to: a('play'), earned_when: a('rank'), effect: a('reward'), reward_form: a('cash') },
    'ranked_competition',
  ],
  [
    'meccabingo.com: Drops & Wins: drops',
    {
      attaches_to: a('play'),
      earned_when: a('random_in_play'),
      effect: a('reward'),
      reward_form: a('cash'),
    },
    'random_drops',
  ],
  [
    'vbet.am: «ԽԱՂԱՏՈՆ» [Khaghaton] random wins promotion',
    { earned_when: a('random_in_play'), effect: a('reward') },
    'random_drops',
  ],
  [
    'vbet.com: €6,000,000 PLAY PARADE Random Prize Drops',
    { attaches_to: a('play'), earned_when: a('random_in_play'), effect: a('reward') },
    'random_drops',
  ],
  [
    "meccabingo.com: Kong's Barrel Blast",
    {
      attaches_to: a('free_entry'),
      earned_when: a('random_pick'),
      effect: a('reward'),
      reward_form: a('mixed'),
    },
    'instant_random_reward',
  ],
  [
    'adjarabet.am: Big League: daily wheel',
    { earned_when: a('random_pick'), effect: a('reward') },
    'instant_random_reward',
  ],
  [
    'vbet.am: «ՓԱՈւԵՐՖՈւԼԼ ԱՆԻՎ» [Powerful Wheel]',
    { earned_when: a('random_pick'), effect: a('reward') },
    'instant_random_reward',
  ],
  [
    'vbet.am: «ՍՓԻՆ ԳԻՖԹՍ» random wins wheel',
    { earned_when: a('random_pick'), effect: a('reward'), reward_form: a('free_spins') },
    'instant_random_reward',
  ],
  [
    'meccabingo.com: Black Friday Prize Draw',
    {
      attaches_to: a('play'),
      earned_when: a('draw'),
      effect: a('reward'),
      reward_form: a('prize'),
    },
    'prize_draw',
  ],
  [
    'adjarabet.am: Big League: weekly Bonus Draw',
    {
      attaches_to: a('play'),
      earned_when: a('draw'),
      effect: a('reward'),
      reward_form: a('prize'),
    },
    'prize_draw',
  ],
  [
    'vbet.com: MERCEDES-BENZ ... IN MAGIC BOX',
    { effect: a('reward'), reward_form: a('prize') },
    'unclassified',
  ],
  [
    'meccabingo.com: £10K Free Power Hour',
    { attaches_to: a('free_entry'), effect: a('reward'), reward_form: a('cash') },
    'free_entry_games',
  ],
  [
    'vbet.com: REFER-A-FRIEND BONUS',
    { attaches_to: a('referral'), effect: a('reward'), reward_form: a('bonus') },
    'refer_a_friend',
  ],
];

describe('rowOf', () => {
  it.each(SPIKE_CASES)('matches every spike case: %s', (_label, logic, row) => {
    expect(rowOf(logic)).toBe(row);
  });

  it('rows are tried in table order', () => {
    expect(rowOf({ effect: a('better_odds'), attaches_to: a('accumulator') })).toBe('odds_boost');
  });

  it('all four answered and no rule matches gives no_matching_row', () => {
    const logic: LogicAnswers = {
      attaches_to: a('single_bet'),
      earned_when: a('bet_wins'),
      effect: a('reward'),
      reward_form: a('cash'),
    };
    expect(rowOf(logic)).toBe('no_matching_row');
  });

  it('bet and get accepts any bet (owner amendment to G10, 2026-11-14)', () => {
    expect(rowOf({ attaches_to: a('any_bet'), earned_when: a('any_result') })).toBe('bet_and_get');
  });

  it('an empty answer set is unclassified', () => {
    expect(rowOf({})).toBe('unclassified');
  });
});

describe('needsItemPage', () => {
  it('is true only for unclassified', () => {
    expect(needsItemPage('unclassified')).toBe(true);
    expect(needsItemPage('no_matching_row')).toBe(false);
    expect(needsItemPage('cashback')).toBe(false);
  });
});

describe('ROWS', () => {
  it('has the 20 ratified rows in order, each with a name', () => {
    expect(ROWS.map((r) => r.id)).toEqual([
      'odds_boost',
      'acca_winnings_boost',
      'bet_builder_boost',
      'profit_boost',
      'paid_as_winner_on_event',
      'stake_back_on_event',
      'acca_loss_refund',
      'bet_loss_refund',
      'bet_and_get',
      'cashback',
      'deposit_offer',
      'signup_reward',
      'ranked_competition',
      'random_drops',
      'instant_random_reward',
      'prize_draw',
      'missions',
      'loyalty',
      'refer_a_friend',
      'free_entry_games',
    ]);
    expect(ROW_NAMES.unclassified).toBe('Not enough information');
    expect(ROW_NAMES.no_matching_row).toBe('Logic not in the table yet');
    expect(ROW_NAMES.acca_winnings_boost).toBe('Accumulator winnings boost');
  });
});
