import { describe, expect, it } from 'vitest';
import { verticalOf } from './verticals.ts';

describe('verticalOf (owner decision D7: word table as data)', () => {
  it('reads labels in English, Armenian, Russian and French', () => {
    expect(verticalOf('Casino')).toBe('casino');
    expect(verticalOf('Կազինո')).toBe('casino');
    expect(verticalOf('Казино')).toBe('casino');
    expect(verticalOf('Sports')).toBe('sports');
    expect(verticalOf('Սպորտ')).toBe('sports');
    expect(verticalOf('Paris sportifs')).toBe('sports');
    expect(verticalOf('Poker')).toBe('poker');
    expect(verticalOf('Bingo')).toBe('bingo');
  });

  it('prefers the longest word, so Live Casino is not Casino', () => {
    expect(verticalOf('Live Կազինո')).toBe('live_casino');
    expect(verticalOf('LIVE CASINO')).toBe('live_casino');
    expect(verticalOf('Casino en direct')).toBe('live_casino');
  });

  it('reads virtual sport as virtuals, not as sports plus virtuals', () => {
    expect(verticalOf('Վիրտուալ Սպորտ')).toBe('virtuals');
    expect(verticalOf('Virtual Sports')).toBe('virtuals');
  });

  it('reads the text of an HTML label and ignores icon-font entities', () => {
    expect(
      verticalOf(
        "<span class='js_pr_n_cats'><i class='dynamic_icon'>&#57365</i>Live Կազինո</span>",
      ),
    ).toBe('live_casino');
  });

  it('says multi when the label names two verticals, and nothing when it names none', () => {
    expect(verticalOf('Sport & Casino')).toBe('multi');
    expect(verticalOf('Promotions')).toBeUndefined();
    expect(verticalOf('')).toBeUndefined();
  });

  it('matches whole words only', () => {
    expect(verticalOf('esportsbook')).toBeUndefined();
  });
});
