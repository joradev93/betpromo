import { describe, expect, it } from 'vitest';
import { LOGIC_QUESTIONS } from './logic.ts';

describe('LOGIC_QUESTIONS', () => {
  it('has the four ratified questions', () => {
    expect(Object.keys(LOGIC_QUESTIONS)).toEqual([
      'attaches_to',
      'earned_when',
      'effect',
      'reward_form',
    ]);
  });

  it('reward_form values are cash, bonus, free_bet, free_spins, tickets, prize, points, mixed', () => {
    expect(LOGIC_QUESTIONS.reward_form).toEqual([
      'cash',
      'bonus',
      'free_bet',
      'free_spins',
      'tickets',
      'prize',
      'points',
      'mixed',
    ]);
  });

  it('attaches_to includes any_bet', () => {
    expect(LOGIC_QUESTIONS.attaches_to).toContain('any_bet');
  });
});
