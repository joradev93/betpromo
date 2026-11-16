import { describe, expect, it } from 'vitest';
import { matchComponents } from './components.ts';
import { ODDS_BOOST, makePromotion } from './test-support.ts';

const comps = (specs: Parameters<typeof makePromotion>[0]['components']) =>
  makePromotion({ name: 'X', components: specs }).components;

describe('matchComponents', () => {
  it('pairs components by row and vertical', () => {
    const casino = {
      vertical: 'casino',
      answers: { attaches_to: 'play', earned_when: 'rank' },
    } as const;
    const out = matchComponents(comps([ODDS_BOOST, casino]), comps([casino, ODDS_BOOST]));
    expect(out).toEqual({
      pairs: [
        [1, 0],
        [0, 1],
      ],
      added: [],
      removed: [],
    });
  });

  it('on a collision pairs by the most equal field values', () => {
    const a = { ...ODDS_BOOST, fields: { max_stake: 10 } };
    const b = { ...ODDS_BOOST, fields: { max_stake: 20 } };
    expect(matchComponents(comps([a, b]), comps([b, a])).pairs).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });

  it('pairs an unclassified component with one that now has a row (same vertical)', () => {
    const before = comps([{ vertical: 'casino', answers: { attaches_to: 'play' } }]);
    const after = comps([
      { vertical: 'casino', answers: { attaches_to: 'play', earned_when: 'rank' } },
    ]);
    expect(matchComponents(before, after)).toEqual({ pairs: [[0, 0]], added: [], removed: [] });
  });

  it('reports unmatched old as removed and unmatched new as added', () => {
    const casino = {
      vertical: 'casino',
      answers: { attaches_to: 'play', earned_when: 'rank' },
    } as const;
    expect(matchComponents(comps([ODDS_BOOST]), comps([casino]))).toEqual({
      pairs: [],
      added: [0],
      removed: [0],
    });
  });
});
