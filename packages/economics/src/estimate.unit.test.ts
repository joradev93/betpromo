/**
 * One component priced (spec §5.3). A term the component does not state is never filled in: the
 * result is "not calculable" and names what is missing (CLAUDE.md rule 2).
 */
import type { Component, LogicAnswers, RowId } from '@betpromo/domain';
import { rowOf } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { estimateComponent } from './estimate.ts';
import type { Estimate, Figure, FigureId } from './types.ts';

const answer = (value: string) => ({ value, evidence: value });

const LOGIC: Readonly<Partial<Record<RowId, readonly [string, string, string]>>> = {
  deposit_offer: ['deposit', 'any_result', 'deposit_match'],
  signup_reward: ['registration', 'any_result', 'reward'],
  refer_a_friend: ['referral', 'any_result', 'reward'],
  cashback: ['play', 'any_result', 'share_back'],
  ranked_competition: ['play', 'rank', 'reward'],
  random_drops: ['play', 'random_in_play', 'reward'],
  instant_random_reward: ['play', 'random_pick', 'reward'],
  prize_draw: ['play', 'draw', 'reward'],
  missions: ['play', 'tasks', 'reward'],
  loyalty: ['play', 'level', 'reward'],
};

function part(
  row: RowId,
  fields: Record<string, unknown>,
  form = 'bonus',
  vertical = 'casino',
): Component {
  const [attaches, earned, effect] = LOGIC[row] ?? ['play', 'any_result', 'reward'];
  const logic = {
    attaches_to: answer(attaches),
    earned_when: answer(earned),
    effect: answer(effect),
    reward_form: answer(form),
  } as unknown as LogicAnswers;
  expect(rowOf(logic)).toBe(row);
  return { vertical, logic, ...fields } as unknown as Component;
}

const EXACT = { rtp: 0.96 };

function figure(e: Estimate, id: FigureId): Figure {
  if (e.kind !== 'estimate') throw new Error(`not calculable: ${e.reason}`);
  const f = e.figures.find((x) => x.id === id);
  if (f === undefined) throw new Error(`no figure ${id}`);
  return f;
}

const value = (e: Estimate, id: FigureId) => figure(e, id).range.high;

describe('deposit offers', () => {
  it('prices the bonus at the minimum deposit and at the full bonus', () => {
    const e = estimateComponent(
      part('deposit_offer', {
        match_percent: 100,
        max_bonus: 200,
        min_deposit: 20,
        wagering_requirement: 20,
        wagering_applies_to: 'bonus',
      }),
      EXACT,
    );
    expect(value(e, 'headline')).toBe(200);
    expect(value(e, 'value_at_min_deposit')).toBeCloseTo(4);
    expect(value(e, 'value_at_max_bonus')).toBeCloseTo(40);
    expect(value(e, 'break_even_wagering')).toBeCloseTo(25);
  });

  it('cannot price a match with no cap and no minimum deposit', () => {
    const e = estimateComponent(part('deposit_offer', { match_percent: 100 }), EXACT);
    expect(e).toMatchObject({ kind: 'not_calculable', reason: 'missing_terms' });
    expect(e.kind === 'not_calculable' ? e.missing : []).toEqual(
      expect.arrayContaining(['max_bonus', 'min_deposit']),
    );
  });

  it('shows the face value as an upper bound when no wagering is stated', () => {
    const e = estimateComponent(
      part('deposit_offer', { match_percent: 100, max_bonus: 200 }),
      EXACT,
    );
    expect(figure(e, 'value_at_max_bonus')).toMatchObject({
      bound: 'up_to',
      note: 'wagering_not_stated',
      range: { low: 200, high: 200 },
    });
    expect(e.kind === 'estimate' ? e.assumptions : []).toContainEqual({
      id: 'wagering_not_stated',
    });
    expect(value(e, 'break_even_wagering')).toBeCloseTo(25);
  });
});

describe('sign-up rewards and free spins', () => {
  it('prices wager-free spins at spins × spin value × RTP', () => {
    const e = estimateComponent(
      part(
        'signup_reward',
        { spins_count: 50, spin_value: 0.2, is_wager_free: true },
        'free_spins',
      ),
      EXACT,
    );
    expect(value(e, 'value_per_player')).toBeCloseTo(9.6);
  });

  it('cannot price spins whose value is not stated', () => {
    const e = estimateComponent(part('signup_reward', { spins_count: 50 }, 'free_spins'), EXACT);
    expect(e).toEqual({ kind: 'not_calculable', reason: 'missing_terms', missing: ['spin_value'] });
  });

  it('never claims a bonus wagered past break-even is free: the simple model cannot price it', () => {
    const e = estimateComponent(
      part('signup_reward', {
        bonus_value: 100,
        wagering_requirement: 40,
        wagering_applies_to: 'bonus',
      }),
      EXACT,
    );
    expect(figure(e, 'value_per_player')).toMatchObject({ unreliable: true });
  });

  it('bounds the value from above when break-even falls inside the RTP range', () => {
    const e = estimateComponent(
      part('signup_reward', {
        bonus_value: 100,
        wagering_requirement: 20,
        wagering_applies_to: 'bonus',
      }),
    );
    // RTP 94%: 100 × (1 − 20 × 0.06) < 0, not modelled; RTP 97%: 100 × (1 − 20 × 0.03) = 40.
    expect(figure(e, 'value_per_player')).toMatchObject({
      bound: 'up_to',
      note: 'not_modelled',
    });
    expect(figure(e, 'value_per_player').range.high).toBeCloseTo(40);
  });

  it('says when the maximum win caps the value', () => {
    const e = estimateComponent(
      part(
        'signup_reward',
        { spins_count: 100, spin_value: 90, wagering_requirement: 3, max_win: 6300 },
        'free_spins',
      ),
    );
    expect(figure(e, 'value_per_player')).toMatchObject({
      bound: 'up_to',
      note: 'capped',
      range: { high: 6300 },
    });
  });

  it('reads a free bet amount as the value of each bet, and names the missing count', () => {
    const e = estimateComponent(part('signup_reward', { free_bet_amount: 90 }, 'free_bet'), EXACT);
    expect(e).toEqual({
      kind: 'not_calculable',
      reason: 'missing_terms',
      missing: ['spins_count'],
    });
    const priced = estimateComponent(
      part(
        'signup_reward',
        { free_bet_amount: 90, spins_count: 70, is_wager_free: true },
        'free_bet',
      ),
      EXACT,
    );
    expect(value(priced, 'value_per_player')).toBeCloseTo(70 * 90 * 0.96);
  });

  it('names the number of spins when only their value is stated', () => {
    const e = estimateComponent(part('signup_reward', { spin_value: 90 }, 'free_spins'), EXACT);
    expect(e).toEqual({
      kind: 'not_calculable',
      reason: 'missing_terms',
      missing: ['spins_count'],
    });
  });

  it('gives a range over the typical slots RTP when no exact RTP is known', () => {
    const e = estimateComponent(
      part('signup_reward', {
        bonus_value: 100,
        wagering_requirement: 10,
        wagering_applies_to: 'bonus',
      }),
    );
    expect(figure(e, 'value_per_player').range.low).toBeCloseTo(40);
    expect(figure(e, 'value_per_player').range.high).toBeCloseTo(70);
    expect(e.kind === 'estimate' ? e.assumptions : []).toContainEqual(
      expect.objectContaining({ id: 'rtp_range', category: 'slots' }),
    );
  });

  it('cannot price wagering on games that do not count towards it', () => {
    const e = estimateComponent(
      part('signup_reward', {
        bonus_value: 100,
        wagering_requirement: 10,
        game_contribution: { slots: 0 },
      }),
      EXACT,
    );
    expect(e).toMatchObject({ kind: 'not_calculable', reason: 'no_contribution' });
  });
});

describe('cashback', () => {
  it('prices cash cashback per 100 of the basis, wager-free by nature', () => {
    const e = estimateComponent(
      part('cashback', { cashback_percent: 10, basis: 'net_loss' }, 'cash'),
      EXACT,
    );
    expect(figure(e, 'value_per_100')).toMatchObject({ range: { low: 10, high: 10 } });
    expect(figure(e, 'value_per_100').bound).toBeUndefined();
  });

  it('bounds bonus cashback from above when no wagering is stated', () => {
    const e = estimateComponent(
      part('cashback', { cashback_percent: 10, basis: 'net_loss' }, 'bonus'),
      EXACT,
    );
    expect(figure(e, 'value_per_100').bound).toBe('up_to');
  });

  it('needs the basis', () => {
    const e = estimateComponent(part('cashback', { cashback_percent: 10 }, 'cash'), EXACT);
    expect(e).toEqual({ kind: 'not_calculable', reason: 'missing_terms', missing: ['basis'] });
  });
});

describe('prize pools', () => {
  it('prices a tournament by its pool and per paid place', () => {
    const e = estimateComponent(
      part('ranked_competition', { prize_pool: 1000, places_paid: 10 }, 'cash'),
      EXACT,
    );
    expect(value(e, 'total_cost')).toBe(1000);
    expect(value(e, 'per_paid_place')).toBe(100);
  });

  it('assumes no RTP for a cash pool: neither wagering nor spins depend on it', () => {
    const e = estimateComponent(part('ranked_competition', { prize_pool: 1000 }, 'cash'));
    expect(e.kind === 'estimate' ? e.assumptions : undefined).toEqual([]);
  });

  it('prices random drops by pool and per day', () => {
    const e = estimateComponent(
      part('random_drops', { prize_pool: 700, duration_days: 7 }, 'cash'),
      EXACT,
    );
    expect(value(e, 'total_cost')).toBe(700);
    expect(value(e, 'per_day')).toBe(100);
  });

  it('shows only the range of an instant random reward', () => {
    const both = estimateComponent(
      part('instant_random_reward', { reward_range: { min: 1, max: 500 } }, 'cash'),
      EXACT,
    );
    expect(figure(both, 'reward_range').range).toEqual({ low: 1, high: 500 });
    const top = estimateComponent(
      part('instant_random_reward', { reward_range: { max: 500 } }, 'cash'),
      EXACT,
    );
    expect(figure(top, 'reward_range')).toMatchObject({
      bound: 'up_to',
      range: { low: 500, high: 500 },
    });
  });
});

describe('group B (user test 6)', () => {
  it('prices a deposit match at the average deposit the manager gives', () => {
    const e = estimateComponent(
      part('deposit_offer', {
        match_percent: 100,
        max_bonus: 200,
        wagering_requirement: 10,
        wagering_applies_to: 'bonus',
      }),
      { rtp: 0.96, deposit: 150 },
    );
    expect(value(e, 'value_at_avg_deposit')).toBeCloseTo(150 * 0.6);
  });

  it('gives a tournament its cost per week from the offer dates', () => {
    const e = estimateComponent(part('ranked_competition', { prize_pool: 70_000 }, 'cash'), {
      offerDays: 70,
    });
    expect(value(e, 'per_week')).toBeCloseTo(7000);
  });
});

describe('wagering named but not counted', () => {
  it('bounds a mixed reward whose wagering basis is stated but not its multiple', () => {
    const e = estimateComponent(
      part('signup_reward', { reward_amount: 6300, wagering_applies_to: 'winnings' }, 'mixed'),
      EXACT,
    );
    expect(figure(e, 'value_per_player').bound).toBe('up_to');
  });

  it('treats free bets like a bonus: no wagering stated means an upper bound', () => {
    const e = estimateComponent(part('signup_reward', { reward_amount: 100 }, 'free_bet'), EXACT);
    expect(figure(e, 'value_per_player').bound).toBe('up_to');
  });
});

describe('what cannot be priced honestly', () => {
  it('names why', () => {
    expect(estimateComponent(part('missions', { tasks: ['Play 10 rounds'] }))).toMatchObject({
      reason: 'completion_unknown',
    });
    expect(estimateComponent(part('prize_draw', { prize: 'A car' }, 'prize'))).toMatchObject({
      reason: 'free_text',
    });
    expect(estimateComponent(part('loyalty', { earn_rate: '1 point per 10' }))).toMatchObject({
      reason: 'free_text',
    });
    expect(estimateComponent(part('refer_a_friend', { referrer_reward: '50 AMD' }))).toMatchObject({
      reason: 'free_text',
    });
  });

  it('prices a referral whose reward is a stated amount', () => {
    const e = estimateComponent(
      part('refer_a_friend', { bonus_value: 50, is_wager_free: true }),
      EXACT,
    );
    expect(value(e, 'value_per_player')).toBe(50);
  });
});
