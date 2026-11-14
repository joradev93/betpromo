/**
 * The four logic questions every component answers (gate G10, docs/logic-taxonomy.md section 1).
 * The comparison row is computed from the answers (rows.ts); names never decide it.
 */

export const LOGIC_QUESTIONS = {
  attaches_to: [
    'single_bet',
    'accumulator',
    'any_bet',
    'bet_builder',
    'selection',
    'customer_bet',
    'deposit',
    'play',
    'registration',
    'referral',
    'free_entry',
  ],
  earned_when: [
    'any_result',
    'bet_wins',
    'bet_loses',
    'match_event',
    'rank',
    'random_in_play',
    'random_pick',
    'draw',
    'tasks',
    'level',
  ],
  effect: [
    'better_odds',
    'extra_winnings',
    'paid_as_winner',
    'stake_back',
    'share_back',
    'deposit_match',
    'reward',
  ],
  reward_form: ['cash', 'bonus', 'free_bet', 'free_spins', 'tickets', 'prize', 'points', 'mixed'],
} as const;

export type LogicQuestion = keyof typeof LOGIC_QUESTIONS;
export type LogicValue<Q extends LogicQuestion> = (typeof LOGIC_QUESTIONS)[Q][number];

/** A stated answer and the exact phrase of the promotion's raw_text that states it. */
export interface Answer<Q extends LogicQuestion> {
  readonly value: LogicValue<Q>;
  readonly evidence: string;
}

/** An unstated answer is absent (CLAUDE.md rule 2). */
export type LogicAnswers = { readonly [Q in LogicQuestion]?: Answer<Q> };

export const LOGIC_QUESTION_NAMES = Object.keys(LOGIC_QUESTIONS) as LogicQuestion[];
