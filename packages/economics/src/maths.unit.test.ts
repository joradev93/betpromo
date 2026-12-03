/**
 * The bonus maths (S10i, docs/superpowers/specs/2026-12-03-money-layer-design.md §5.2): the simple
 * public model, checked against the worked examples in the research behind the spec.
 */
import { describe, expect, it } from 'vitest';
import {
  RTP_RANGES,
  bonusValue,
  breakEven,
  categoryOf,
  contributionOf,
  over,
  rtpOf,
} from './maths.ts';

describe('bonusValue', () => {
  const bonus = { amount: 100, basis: 'bonus', rtp: 0.96, c: 1 } as const;

  it('takes the expected loss while wagering off the bonus', () => {
    expect(bonusValue({ ...bonus, wagering: 20 })).toBeCloseTo(20);
    expect(bonusValue({ ...bonus, wagering: 10 })).toBeCloseTo(60);
  });

  it('never goes below zero on a bonus: bonus money cannot cost the player more than itself', () => {
    expect(bonusValue({ ...bonus, wagering: 30 })).toBe(0);
  });

  it('wagers the deposit too on deposit_and_bonus, down to losing the whole deposit', () => {
    const both = { ...bonus, basis: 'deposit_and_bonus', deposit: 100 } as const;
    expect(bonusValue({ ...both, wagering: 10 })).toBeCloseTo(20);
    expect(bonusValue({ ...both, wagering: 40 })).toBeCloseTo(-100);
  });

  it('needs more turnover when a game counts only partly towards wagering', () => {
    expect(bonusValue({ ...bonus, c: 0.5, wagering: 10 })).toBeCloseTo(20);
  });

  it('is capped by a maximum win', () => {
    expect(bonusValue({ ...bonus, wagering: 0, cap: 50 })).toBe(50);
  });
});

describe('breakEven', () => {
  it('is contribution over house edge: 25x at RTP 96%', () => {
    expect(breakEven({ rtp: 0.96, c: 1, basis: 'bonus' })).toBeCloseTo(25);
    expect(breakEven({ rtp: 0.96, c: 1, basis: 'winnings' })).toBeCloseTo(25);
  });

  it('is lower when the deposit is wagered too', () => {
    expect(
      breakEven({ rtp: 0.96, c: 1, basis: 'deposit_and_bonus', amount: 100, deposit: 100 }),
    ).toBeCloseTo(12.5);
  });
});

describe('over', () => {
  it('evaluates both ends of an RTP range and keeps them in order', () => {
    const r = over(RTP_RANGES.slots, (rtp) => breakEven({ rtp, c: 1, basis: 'bonus' }));
    expect(r.low).toBeCloseTo(16.667, 2);
    expect(r.high).toBeCloseTo(33.333, 2);
  });
});

describe('the assumptions', () => {
  it('takes the RTP range from the product, never from game names', () => {
    expect(categoryOf('live_casino')).toBe('live');
    expect(categoryOf('casino')).toBe('slots');
    expect(RTP_RANGES).toEqual({
      slots: { low: 0.94, high: 0.97 },
      live: { low: 0.94, high: 0.995 },
    });
  });

  it('uses an exact RTP when one is given', () => {
    expect(rtpOf('slots', { rtp: 0.96 })).toEqual({
      range: { low: 0.96, high: 0.96 },
      assumption: { id: 'rtp_exact', rtp: 0.96 },
    });
    expect(rtpOf('live', {})).toEqual({
      range: RTP_RANGES.live,
      assumption: { id: 'rtp_range', category: 'live', range: RTP_RANGES.live },
    });
  });

  it('uses an RTP range the manager sets, and one value when both ends are equal', () => {
    expect(rtpOf('slots', { rtp: { low: 0.95, high: 0.98 } })).toEqual({
      range: { low: 0.95, high: 0.98 },
      assumption: { id: 'rtp_range', category: 'slots', range: { low: 0.95, high: 0.98 } },
    });
    expect(rtpOf('slots', { rtp: { low: 0.96, high: 0.96 } })).toEqual({
      range: { low: 0.96, high: 0.96 },
      assumption: { id: 'rtp_exact', rtp: 0.96 },
    });
  });

  it('reads a stated contribution only for the matching category key', () => {
    expect(contributionOf({ game_contribution: { slots: 50 } }, 'slots')).toEqual({
      c: 0.5,
      assumed: false,
    });
    expect(contributionOf({ game_contribution: { roulette: 10 } }, 'slots')).toEqual({
      c: 1,
      assumed: true,
    });
    expect(contributionOf({}, 'slots')).toEqual({ c: 1, assumed: true });
    expect(contributionOf({ game_contribution: { table_games: 0 } }, 'live')).toEqual({
      c: 0,
      assumed: false,
    });
  });
});
