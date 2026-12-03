/**
 * "What if" on the draft (S10i step 3): which terms the manager can try, a changed copy that never
 * touches the draft itself, and the total for a number of players.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { estimatePromotion } from './promotion.ts';
import {
  choicesOf,
  differenceOf,
  knobsOf,
  perPlayerValue,
  totalFor,
  withChanges,
} from './what-if.ts';

const answer = (value: string) => ({ value, evidence: value });

const component = (logic: [string, string, string], form: string, fields: object) => ({
  vertical: 'casino',
  logic: {
    attaches_to: answer(logic[0]),
    earned_when: answer(logic[1]),
    effect: answer(logic[2]),
    reward_form: answer(form),
  },
  ...fields,
});

const offer = (...components: object[]): ParsedPromotion =>
  ({
    name: 'Draft',
    raw_text: 'Draft',
    currency: 'AMD',
    verticals: ['casino'],
    components,
  }) as unknown as ParsedPromotion;

const DEPOSIT: [string, string, string] = ['deposit', 'any_result', 'deposit_match'];
const SIGNUP: [string, string, string] = ['registration', 'any_result', 'reward'];

describe('knobsOf', () => {
  it('lists the stated priced terms with their values', () => {
    const knobs = knobsOf(
      offer(
        component(DEPOSIT, 'bonus', {
          match_percent: 100,
          max_bonus: 200,
          spins_count: 50,
          spin_value: 0.2,
          wagering_requirement: 20,
        }),
      ),
    );
    expect(knobs.map((k) => [k.key, k.value])).toEqual([
      ['0:spins_count', 50],
      ['0:spin_value', 0.2],
      ['0:wagering_requirement', 20],
      ['0:match_percent', 100],
      ['0:max_bonus', 200],
    ]);
  });

  it('offers wagering to try where none is stated, empty, but not on a wager-free reward', () => {
    const open = knobsOf(offer(component(SIGNUP, 'bonus', { reward_amount: 100 })));
    expect(open.find((k) => k.field === 'wagering_requirement')).toEqual({
      key: '0:wagering_requirement',
      at: 0,
      field: 'wagering_requirement',
    });
    const free = knobsOf(
      offer(component(SIGNUP, 'bonus', { reward_amount: 100, is_wager_free: true })),
    );
    expect(free.some((k) => k.field === 'wagering_requirement')).toBe(false);
  });

  it('offers the deposit wagering before the bonus when the offer states it', () => {
    const knobs = knobsOf(
      offer(component(DEPOSIT, 'bonus', { match_percent: 100, deposit_wagering_requirement: 5 })),
    );
    expect(knobs.find((k) => k.field === 'deposit_wagering_requirement')?.value).toBe(5);
  });

  it('keys a term stated in a level to that level', () => {
    const knobs = knobsOf(
      offer(
        component(DEPOSIT, 'bonus', {
          levels: [
            { condition: '1st', match_percent: 100, max_bonus: 100 },
            { condition: '2nd', match_percent: 50, max_bonus: 200 },
          ],
        }),
      ),
    );
    expect(knobs.find((k) => k.key === '0.1:max_bonus')).toMatchObject({ level: 1, value: 200 });
  });
});

describe('withChanges', () => {
  it('changes a copy, the component and a level, and leaves the draft as it was', () => {
    const draft = offer(
      component(DEPOSIT, 'bonus', {
        wagering_requirement: 20,
        levels: [{ condition: '1st', match_percent: 100, max_bonus: 100 }],
      }),
    );
    const before = structuredClone(draft);
    const changed = withChanges(draft, { '0:wagering_requirement': 30, '0.0:max_bonus': 150 });
    expect(draft).toEqual(before);
    const part = changed.components[0] as unknown as Record<string, unknown>;
    expect(part['wagering_requirement']).toBe(30);
    expect((part['levels'] as Record<string, unknown>[])[0]?.['max_bonus']).toBe(150);
  });
});

describe('totalFor', () => {
  const parts = estimatePromotion(
    offer(
      component(SIGNUP, 'bonus', { reward_amount: 100, is_wager_free: true }),
      component(SIGNUP, 'bonus', { reward_amount: 50, is_wager_free: true }),
    ),
  );

  it('multiplies the value per player by the players', () => {
    expect(totalFor(parts, 100)).toEqual({ range: { low: 15_000, high: 15_000 }, upTo: false });
  });

  it('gives no total when a value is not modelled, never 0', () => {
    const high = estimatePromotion(
      offer(component(SIGNUP, 'bonus', { reward_amount: 100, wagering_requirement: 35 })),
      { rtp: 0.96 },
    );
    expect(totalFor(high, 1000)).toBeUndefined();
  });

  it('gives a total for deposit levels that state no maximum bonus', () => {
    const levels = estimatePromotion(
      offer(
        component(DEPOSIT, 'bonus', {
          levels: [
            { condition: '1st', match_percent: 100, min_deposit: 1000, wagering_requirement: 5 },
            { condition: '2nd', match_percent: 120, min_deposit: 5000, wagering_requirement: 5 },
          ],
        }),
      ),
      { rtp: 0.96 },
    );
    expect(totalFor(levels, 1000, 0.4)?.range.high).toBeCloseTo(2_240_000);
  });

  it('gives no total for no players', () => {
    expect(totalFor(parts, 0)).toBeUndefined();
  });
});

describe('group B (user test 6)', () => {
  it('counts the best choice once when the player picks one of a choice group', () => {
    const parts = estimatePromotion(
      offer(
        component(SIGNUP, 'bonus', { reward_amount: 100, is_wager_free: true, choice_group: 'A' }),
        component(SIGNUP, 'bonus', { reward_amount: 300, is_wager_free: true, choice_group: 'A' }),
        component(SIGNUP, 'bonus', { reward_amount: 50, is_wager_free: true }),
      ),
    );
    expect(perPlayerValue(parts)).toEqual({ range: { low: 350, high: 350 }, upTo: false });
    expect(choicesOf(parts)).toEqual([
      { group: 'A', at: [0, 1], best: expect.objectContaining({ range: { low: 300, high: 300 } }) },
    ]);
  });

  it('scales the total by the share of players who take the offer', () => {
    const parts = estimatePromotion(
      offer(component(SIGNUP, 'bonus', { reward_amount: 100, is_wager_free: true })),
    );
    expect(totalFor(parts, 1000, 0.4)?.range).toEqual({ low: 40_000, high: 40_000 });
  });

  it('gives the difference to a base offer at the same RTP end', () => {
    expect(differenceOf({ low: 4856, high: 5561 }, { low: 6300, high: 6300 })).toEqual({
      low: 739,
      high: 1444,
    });
  });
});
