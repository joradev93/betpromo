/**
 * The calculator's table (owner request after user test 6, 2026-12-03): every promotion on the line
 * priced under the same assumptions, the difference to your draft, the cost for N players.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { CompareColumn } from './compare-table.ts';
import { moneyTable } from './money-table.ts';

describe('the calculator table', () => {
  const answer = (value: string) => ({ value, evidence: value });
  const depositPart = {
    vertical: 'casino',
    logic: {
      attaches_to: answer('deposit'),
      earned_when: answer('any_result'),
      effect: answer('deposit_match'),
      reward_form: answer('bonus'),
    },
    match_percent: 100,
    max_bonus: 20_000,
    wagering_requirement: 10,
    wagering_applies_to: 'bonus',
  };
  const poolPart = {
    vertical: 'casino',
    logic: {
      attaches_to: answer('play'),
      earned_when: answer('rank'),
      effect: answer('reward'),
      reward_form: answer('cash'),
    },
    prize_pool: 1_000_000,
  };
  const missionPart = {
    vertical: 'casino',
    logic: {
      attaches_to: answer('play'),
      earned_when: answer('tasks'),
      effect: answer('reward'),
      reward_form: answer('bonus'),
    },
    tasks: ['Play 10 rounds'],
  };
  const offer = (components: unknown[]): ParsedPromotion =>
    ({
      name: 'Offer',
      raw_text: 'Offer',
      currency: 'AMD',
      verticals: ['casino'],
      components,
    }) as unknown as ParsedPromotion;
  const priced: CompareColumn = {
    id: 'draft',
    kind: 'draft',
    party: 'Your draft',
    promotion: offer([depositPart]),
    onLine: [0],
  };
  // The competitor's tournament is not on this line: only the deposit part is priced here.
  const rival: CompareColumn = {
    id: 'rival',
    kind: 'competitor',
    party: 'rival.example',
    promotion: offer([depositPart, poolPart]),
    onLine: [0],
  };

  it('prices only the parts on the line', () => {
    const { rows } = moneyTable([priced, rival], {});
    expect(rows.find((r) => r.key === 'money.value_at_max_bonus')?.cells).toEqual([
      '8,000 – 14,000 AMD',
      '8,000 – 14,000 AMD',
    ]);
    expect(rows.find((r) => r.key === 'money.total_cost')).toBeUndefined();
    expect(rows.find((r) => r.key === 'money.not_calculable')).toBeUndefined();
    expect(rows.find((r) => r.key === 'money.assumptions')?.cells[0]).toContain('At RTP 94–97%');
  });

  it('marks each value as more, less or the same as the first column, in neutral words', () => {
    const easier: CompareColumn = {
      ...rival,
      promotion: offer([{ ...depositPart, wagering_requirement: 5 }]),
    };
    const { rows } = moneyTable([priced, easier, rival], {});
    const row = rows.find((r) => r.key === 'money.value_at_max_bonus');
    expect(row?.trend).toEqual([
      undefined,
      { direction: 'up', text: '3,000 – 6,000 AMD more than Your draft' },
      { direction: 'same', text: 'the same as Your draft' },
    ]);
    // A per-player value never compares with the wagering a bonus breaks even at.
    expect(rows.find((r) => r.key === 'money.break_even_wagering')?.trend).toBeUndefined();
  });

  it('says why there is no total for the players, never an empty cell (user test 7)', () => {
    const high: CompareColumn = {
      ...priced,
      promotion: offer([{ ...depositPart, wagering_requirement: 40 }]),
    };
    const { rows } = moneyTable([high], { players: 1000 });
    expect(rows.find((r) => r.key === 'money.players')?.cells).toEqual([
      'not modelled: wagering at or above break-even',
    ]);
  });

  it('says what could not be priced, also next to parts that could', () => {
    const mission: CompareColumn = {
      id: 'm',
      kind: 'competitor',
      party: 'tasks.example',
      promotion: offer([missionPart]),
      onLine: [0],
    };
    const spinsNoValue = {
      ...depositPart,
      match_percent: undefined,
      max_bonus: undefined,
      wagering_requirement: undefined,
      wagering_applies_to: undefined,
      logic: { ...depositPart.logic, reward_form: answer('free_spins') },
      spins_count: 50,
    };
    const mixed: CompareColumn = {
      id: 'x',
      kind: 'competitor',
      party: 'mixed.example',
      promotion: offer([depositPart, spinsNoValue]),
      onLine: [0, 1],
    };
    const row = moneyTable([priced, mission, mixed], {}).rows.find(
      (r) => r.key === 'money.not_calculable',
    );
    expect(row?.cells[0]).toBeUndefined();
    expect(row?.cells[1]).toMatch(/^Not calculable: how many players finish is unknown/);
    expect(row?.cells[2]).toMatch(/value per spin is not stated/);
  });

  it('says how much more or less each offer is worth than your draft', () => {
    const smaller: CompareColumn = {
      id: 'small',
      kind: 'competitor',
      party: 'small.example',
      promotion: offer([{ ...depositPart, max_bonus: 10_000 }]),
      onLine: [0],
    };
    const row = moneyTable([priced, smaller], {}).rows.find((r) => r.key === 'money.difference');
    expect(row?.label).toBe('Difference vs Your draft');
    expect(row?.cells).toEqual([undefined, '4,000 – 7,000 AMD less per player']);
  });

  it('adds the cost for the players and take-up the manager types', () => {
    const { rows } = moneyTable([priced], { context: { rtp: 0.96 }, players: 1000, takeUp: 0.5 });
    const row = rows.find((r) => r.key === 'money.players');
    expect(row?.label).toBe('For 1,000 players at 50% take-up');
    expect(row?.cells).toEqual(['6,000,000 AMD']);
  });

  it('gives each level its own row', () => {
    const levelled: CompareColumn = {
      ...priced,
      promotion: offer([
        {
          ...depositPart,
          match_percent: undefined,
          max_bonus: undefined,
          levels: [
            { condition: '1st', match_percent: 100, max_bonus: 1000 },
            { condition: '2nd', match_percent: 50, max_bonus: 2000 },
          ],
        },
      ]),
    };
    const labels = moneyTable([levelled], {}).rows.map((r) => r.label);
    expect(labels).toContain('Level 1 · Value at the full bonus');
    expect(labels).toContain('Level 2 · Value at the full bonus');
  });

  it('shows break-even once, and notes the cap and the model only when they apply', () => {
    const capped: CompareColumn = {
      ...priced,
      promotion: offer([{ ...depositPart, max_win: 1000 }]),
    };
    const table = moneyTable([capped, rival], {});
    expect(table.rows.filter((r) => r.key === 'money.break_even_wagering')).toHaveLength(1);
    expect(table.capped).toBe(true);
    expect(table.modelled).toBe(true);
    const pools = moneyTable([{ ...rival, promotion: offer([poolPart]), onLine: [0] }], {});
    expect(pools.modelled).toBe(false);
  });

  it('says the player picks one of a choice group, and what the best is worth', () => {
    const choice = (amount: number) => ({
      ...depositPart,
      match_percent: undefined,
      max_bonus: undefined,
      wagering_requirement: undefined,
      wagering_applies_to: undefined,
      logic: {
        ...depositPart.logic,
        attaches_to: answer('registration'),
        effect: answer('reward'),
      },
      choice_group: 'A',
      reward_amount: amount,
      is_wager_free: true,
    });
    const picks: CompareColumn = {
      ...rival,
      promotion: offer([choice(100), choice(300)]),
      onLine: [0, 1],
    };
    const row = moneyTable([picks], {}).rows.find((r) => r.key === 'money.choice');
    expect(row?.cells).toEqual(['The player picks one of 1, 2: worth up to 300 AMD']);
  });
});
