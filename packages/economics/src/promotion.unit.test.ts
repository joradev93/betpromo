/**
 * A whole promotion priced: each component, each level or deposit tier, and the totals that really
 * add up (spec §5.3 "Levels"): deposit levels and tournament place prizes, never alternatives.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { estimatePromotion } from './promotion.ts';
import type { Estimate, FigureId } from './types.ts';

const answer = (value: string) => ({ value, evidence: value });

const deposit = { attaches: 'deposit', earned: 'any_result', effect: 'deposit_match' };
const rank = { attaches: 'play', earned: 'rank', effect: 'reward' };

function promotion(
  logic: { attaches: string; earned: string; effect: string },
  fields: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  form = 'bonus',
): ParsedPromotion {
  const component = {
    vertical: 'casino',
    logic: {
      attaches_to: answer(logic.attaches),
      earned_when: answer(logic.earned),
      effect: answer(logic.effect),
      reward_form: answer(form),
    },
    ...fields,
  };
  return {
    name: 'Offer',
    raw_text: 'Offer text',
    currency: 'AMD',
    components: [component],
    verticals: ['casino'],
    ...extra,
  } as unknown as ParsedPromotion;
}

const high = (e: Estimate, id: FigureId): number | undefined =>
  e.kind === 'estimate' ? e.figures.find((f) => f.id === id)?.range.high : undefined;

const EXACT = { rtp: 0.96 };

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('missing');
  return v;
}

describe('estimatePromotion', () => {
  it('prices each deposit level and adds them up if the player makes every deposit', () => {
    const [part] = estimatePromotion(
      promotion(deposit, {
        levels: [
          {
            condition: '1st deposit',
            match_percent: 100,
            max_bonus: 100,
            wagering_requirement: 10,
            wagering_applies_to: 'bonus',
          },
          {
            condition: '2nd deposit',
            match_percent: 50,
            max_bonus: 200,
            wagering_requirement: 10,
            wagering_applies_to: 'bonus',
          },
        ],
      }),
      EXACT,
    );
    expect(part?.levels.map((l) => high(l.estimate, 'value_at_max_bonus'))).toEqual([
      expect.closeTo(60),
      expect.closeTo(120),
    ]);
    expect(part?.total?.assumption).toEqual({ id: 'every_deposit', at: 'max_bonus' });
    expect(part?.total?.figure.range.high).toBeCloseTo(180);
  });

  it('adds up deposit levels with no maximum bonus at each minimum deposit, and says so', () => {
    const offer = promotion(deposit, {
      levels: [
        { condition: '1st', match_percent: 100, min_deposit: 1000, wagering_requirement: 5 },
        { condition: '2nd', match_percent: 120, min_deposit: 5000, wagering_requirement: 5 },
      ],
    });
    const [atMin] = estimatePromotion(offer, EXACT);
    expect(atMin?.total?.assumption).toEqual({ id: 'every_deposit', at: 'min_deposit' });
    // 1,000 × 0.8 + 6,000 × 0.8 at RTP 96% and 5x on the bonus.
    expect(atMin?.total?.figure.range.high).toBeCloseTo(5600);

    const [atAverage] = estimatePromotion(offer, { ...EXACT, deposit: 10_000 });
    expect(atAverage?.total?.assumption).toEqual({ id: 'every_deposit', at: 'avg_deposit' });
    // 10,000 × 0.8 + 12,000 × 0.8.
    expect(atAverage?.total?.figure.range.high).toBeCloseTo(17_600);
  });

  it('gives nothing for a level whose minimum deposit is above the average deposit', () => {
    const offer = promotion(deposit, {
      levels: [
        { condition: '1st', match_percent: 100, min_deposit: 1000, wagering_requirement: 5 },
        { condition: '2nd', match_percent: 120, min_deposit: 5000, wagering_requirement: 5 },
      ],
    });
    const [part] = estimatePromotion(offer, { ...EXACT, deposit: 1200 });
    const second = part?.levels[1]?.estimate;
    const below =
      second?.kind === 'estimate'
        ? second.figures.find((f) => f.id === 'value_at_avg_deposit')
        : undefined;
    expect(below).toMatchObject({ range: { low: 0, high: 0 }, note: 'below_min_deposit' });
    // Only the first deposit pays at 1,200: 1,200 × 0.8.
    expect(part?.total?.figure.range.high).toBeCloseTo(960);
  });

  it('adds up capped levels as an upper bound, and says a total is not modelled (user test 7)', () => {
    const capped = promotion(deposit, {
      levels: [
        {
          condition: '1st',
          match_percent: 100,
          min_deposit: 1000,
          wagering_requirement: 5,
          max_win: 500,
        },
        { condition: '2nd', match_percent: 100, min_deposit: 1000, wagering_requirement: 5 },
      ],
    });
    const [up] = estimatePromotion(capped, EXACT);
    expect(up?.total?.figure).toMatchObject({ bound: 'up_to', note: 'capped' });
    expect(up?.total?.figure.range.high).toBeCloseTo(1300);

    const high = promotion(deposit, {
      levels: [
        { condition: '1st', match_percent: 100, min_deposit: 1000, wagering_requirement: 40 },
        { condition: '2nd', match_percent: 100, min_deposit: 1000, wagering_requirement: 5 },
      ],
    });
    const [none] = estimatePromotion(high, EXACT);
    expect(none?.total?.figure.unreliable).toBe(true);
  });

  it('prices each deposit level at its own deposit, for the share of players who make it', () => {
    const offer = promotion(deposit, {
      levels: [
        { condition: '1st', match_percent: 100, min_deposit: 1000, wagering_requirement: 5 },
        { condition: '2nd', match_percent: 100, min_deposit: 1000, wagering_requirement: 5 },
      ],
    });
    const [part] = estimatePromotion(offer, {
      ...EXACT,
      deposit: 2000,
      levels: [undefined, { deposit: 5000, reach: 0.4 }],
    });
    // 2,000 × 0.8 for everyone, then 5,000 × 0.8 for 40% of them.
    expect(part?.total?.figure.range.high).toBeCloseTo(1600 + 1600);
    expect(part?.total?.assumption).toEqual({
      id: 'every_deposit',
      at: 'avg_deposit',
      shares: true,
    });
  });

  it('takes off the deposit wagered before the bonus, and caps each level at its max win (parser 2026-12-03)', () => {
    const toto = promotion(deposit, {
      wagering_requirement: 5,
      wagering_applies_to: 'bonus',
      deposit_wagering_requirement: 5,
      levels: [
        { condition: '1st', match_percent: 100, min_deposit: 1000, max_win: 3000 },
        { condition: '2nd', match_percent: 120, min_deposit: 5000, max_win: 500 },
      ],
    });
    const [part] = estimatePromotion(toto, EXACT);
    // 1,000 bonus × (1 − 5 × 4%) = 800, less the deposit's 5 × 1,000 × 4% = 200.
    expect(high(must(part?.levels[0]).estimate, 'value_at_min_deposit')).toBeCloseTo(600);
    // 6,000 × 0.8 − 5 × 5,000 × 4% = 3,800, cut to the 500 max win.
    expect(high(must(part?.levels[1]).estimate, 'value_at_min_deposit')).toBeCloseTo(500);
    const first = must(part?.levels[0]).estimate;
    expect(first.kind === 'estimate' ? first.assumptions : []).toContainEqual({
      id: 'deposit_wagering',
      times: 5,
    });
  });

  it('reads wagering stated only in the levels, level by level', () => {
    const [part] = estimatePromotion(
      promotion(deposit, {
        max_bonus: 100,
        levels: [
          { condition: 'Slots', match_percent: 100, wagering_requirement: 10 },
          { condition: 'Live', match_percent: 50, wagering_requirement: 20 },
        ],
      }),
      EXACT,
    );
    for (const level of part?.levels ?? []) {
      const figure =
        level.estimate.kind === 'estimate'
          ? level.estimate.figures.find((f) => f.id === 'value_at_max_bonus')
          : undefined;
      expect(figure?.bound).toBeUndefined();
    }
  });

  it('prices each deposit tier and gives no total when a tier cannot be priced', () => {
    const [part] = estimatePromotion(
      promotion(deposit, {
        deposits_covered: [
          { deposit_number: 1, match_percent: 100, max_bonus: 100 },
          { deposit_number: 2, match_percent: 50 },
        ],
        wagering_requirement: 10,
        wagering_applies_to: 'bonus',
      }),
      EXACT,
    );
    expect(part?.levels.map((l) => l.condition)).toEqual(['Deposit 1', 'Deposit 2']);
    expect(
      high(
        part?.levels[0]?.estimate ?? { kind: 'not_calculable', reason: 'not_priced' },
        'value_at_max_bonus',
      ),
    ).toBeCloseTo(60);
    expect(part?.levels[1]?.estimate).toMatchObject({
      kind: 'not_calculable',
      missing: expect.arrayContaining(['max_bonus']),
    });
    expect(part?.total).toBeUndefined();
  });

  it('adds up the stated place prizes of a tournament with no stated pool', () => {
    const [part] = estimatePromotion(
      promotion(
        rank,
        {
          levels: [
            { condition: '1st place', bonus_value: 500 },
            { condition: '2nd place', bonus_value: 300 },
          ],
        },
        {},
        'cash',
      ),
      EXACT,
    );
    expect(part?.total).toMatchObject({
      figure: { id: 'total_cost', range: { low: 800, high: 800 } },
      assumption: { id: 'stated_prizes' },
    });
  });

  it('never combines alternatives in one choice group', () => {
    // Built without parsePromotion: only the shape matters here, not the evidence checks.
    const alternative = (fields: Record<string, unknown>, form: string) => ({
      vertical: 'casino',
      choice_group: 'A',
      logic: {
        attaches_to: answer('registration'),
        earned_when: answer('any_result'),
        effect: answer('reward'),
        reward_form: answer(form),
      },
      is_wager_free: true,
      ...fields,
    });
    const offer = {
      name: 'Pick one',
      raw_text: 'Pick one: 100 AMD bonus or 50 spins.',
      currency: 'AMD',
      verticals: ['casino'],
      components: [
        alternative({ reward_amount: 100 }, 'bonus'),
        alternative({ spins_count: 50, spin_value: 1 }, 'free_spins'),
      ],
    } as unknown as ParsedPromotion;
    const parts = estimatePromotion(offer, EXACT);
    expect(parts).toHaveLength(2);
    expect(parts.every((p) => p.total === undefined)).toBe(true);
  });
});

describe('final review fixes', () => {
  const drops = { attaches: 'play', earned: 'random_in_play', effect: 'reward' };

  it('never divides one place prize by every paid place', () => {
    const [part] = estimatePromotion(
      promotion(
        rank,
        {
          places_paid: 700,
          levels: [
            { condition: '1st Rank', bonus_value: 3000 },
            { condition: '2nd Rank', bonus_value: 1000 },
          ],
        },
        {},
        'cash',
      ),
      EXACT,
    );
    const ids = part?.levels.flatMap((l) =>
      l.estimate.kind === 'estimate' ? l.estimate.figures.map((f) => f.id) : [],
    );
    expect(ids).not.toContain('per_paid_place');
  });

  it('does not repeat the whole pool under each level of random drops', () => {
    const [part] = estimatePromotion(
      promotion(
        drops,
        {
          prize_pool: 302_000,
          levels: [{ condition: 'Daily' }, { condition: 'Weekly' }],
        },
        {},
        'cash',
      ),
      EXACT,
    );
    for (const level of part?.levels ?? []) {
      expect(high(level.estimate, 'total_cost')).toBeUndefined();
    }
  });

  it('never gives a negative cost, in a figure or in a total', () => {
    const [single] = estimatePromotion(
      promotion(
        { attaches: 'deposit', earned: 'any_result', effect: 'reward' },
        {
          reward_amount: 50,
          min_deposit: 50,
          wagering_requirement: 10,
          wagering_applies_to: 'deposit_and_bonus',
        },
      ),
    );
    const figure =
      single?.estimate?.kind === 'estimate'
        ? single.estimate.figures.find((f) => f.id === 'value_per_player')
        : undefined;
    expect(figure?.range.low).toBeGreaterThanOrEqual(0);
  });

  it('hides the bare component when its levels carry the terms', () => {
    const [part] = estimatePromotion(
      promotion(
        { attaches: 'registration', earned: 'any_result', effect: 'reward' },
        {
          reward_amount: 100,
          levels: [
            { condition: 'VIP', wagering_requirement: 10 },
            { condition: 'Standard', wagering_requirement: 35 },
          ],
        },
      ),
      EXACT,
    );
    expect(part?.estimate).toBeUndefined();
    expect(part?.levels).toHaveLength(2);
  });

  it('prices deposit tiers nested inside levels and names the right missing terms', () => {
    const [part] = estimatePromotion(
      promotion(deposit, {
        levels: [
          {
            condition: 'Crypto',
            deposits_covered: [
              { deposit_number: 1, match_percent: 130 },
              { deposit_number: 2, match_percent: 140 },
            ],
          },
        ],
      }),
      EXACT,
    );
    expect(part?.levels.map((l) => l.condition)).toEqual([
      'Crypto · Deposit 1',
      'Crypto · Deposit 2',
    ]);
    expect(part?.levels[0]?.estimate).toMatchObject({
      kind: 'not_calculable',
      missing: ['max_bonus', 'min_deposit'],
    });
  });

  it('passes the offer dates on, so a tournament gets its cost per week', () => {
    const [part] = estimatePromotion(
      promotion(
        rank,
        { prize_pool: 140_000 },
        { starts_on: '2026-10-05', ends_on: '2026-10-18' },
        'cash',
      ),
    );
    expect(
      high(part?.estimate ?? { kind: 'not_calculable', reason: 'not_priced' }, 'per_week'),
    ).toBeCloseTo(70_000);
  });
});
