import { describe, expect, it } from 'vitest';
import { PROVISIONAL_AT, SAME_AT, passesGate, similarity } from './similarity.ts';
import { ODDS_BOOST, listed, makePromotion, observed, recordOf } from './test-support.ts';

const CASINO_PLAY = { vertical: 'casino', answers: { attaches_to: 'play' } } as const;
const CASINO_RANK = {
  vertical: 'casino',
  answers: { attaches_to: 'play', earned_when: 'rank' },
} as const;

describe('passesGate (tier 3 hard gate)', () => {
  it('fails when the verticals differ, even with the same name', () => {
    const r = recordOf('p1', observed(makePromotion({ name: 'Boost', components: [ODDS_BOOST] })));
    const o = observed(makePromotion({ name: 'Boost', components: [CASINO_RANK] }));
    expect(passesGate(r, o)).toBe(false);
  });

  it('lets unclassified pass the row gate when the vertical matches', () => {
    const r = recordOf('p1', observed(makePromotion({ name: 'Slot', components: [CASINO_PLAY] })));
    const o = observed(makePromotion({ name: 'Slot', components: [CASINO_RANK] }));
    expect(passesGate(r, o)).toBe(true);
  });

  it('lets a promotion seen only on a list pass (no row, no vertical yet, D4)', () => {
    const r = recordOf('p1', observed(makePromotion({ name: 'Slot', components: [CASINO_RANK] })));
    expect(passesGate(r, listed('Slot'))).toBe(true);
  });

  it('fails for a rejected pair', () => {
    const r = recordOf('p1', listed('Slot'), { rejected_matches: ['slot|'] });
    expect(passesGate(r, listed('Slot'))).toBe(false);
  });
});

describe('similarity', () => {
  it('is 1 for a list card with the same name as the record', () => {
    expect(similarity(recordOf('p1', listed('Slot Royale')), listed('Slot Royale'))).toBe(1);
  });

  it('uses the best of every name the record has had', () => {
    const r = recordOf('p1', listed('New Name'), { known_names: ['Old Name Here', 'New Name'] });
    expect(similarity(r, listed('Old Name Here'))).toBe(1);
  });

  it('is at least SAME_AT for the same name after the row became known', () => {
    const r = recordOf('p1', observed(makePromotion({ name: 'Slot', components: [CASINO_PLAY] })));
    const o = observed(makePromotion({ name: 'Slot', components: [CASINO_RANK] }));
    expect(similarity(r, o)).toBeGreaterThanOrEqual(SAME_AT);
  });

  it('is below PROVISIONAL_AT for unrelated names', () => {
    expect(similarity(recordOf('p1', listed('Old offer')), listed('Brand new thing'))).toBeLessThan(
      PROVISIONAL_AT,
    );
  });
});
