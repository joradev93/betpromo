import { describe, expect, it } from 'vitest';
import { signatureOf } from './signature.ts';
import { ODDS_BOOST, listed, makePromotion, observed } from './test-support.ts';

const CASINO_PARTIAL = { vertical: 'casino', answers: { attaches_to: 'play' } } as const;

describe('signatureOf (tier 2)', () => {
  it('gives "£100 Welcome Bonus" and "Welcome Bonus up to £200" the same signature', () => {
    const a = makePromotion({ name: '£100 Welcome Bonus', components: [ODDS_BOOST] });
    const b = makePromotion({ name: 'Welcome Bonus up to £200', components: [ODDS_BOOST] });
    expect(signatureOf(observed(a))).toBe(signatureOf(observed(b)));
  });

  it('is the name and every component row and vertical, in a fixed order', () => {
    const p = makePromotion({ name: 'Boost', components: [ODDS_BOOST, CASINO_PARTIAL] });
    expect(signatureOf(observed(p))).toBe('boost|casino/unclassified,sports/odds_boost');
  });

  it('does not depend on the order of the components', () => {
    const a = makePromotion({ name: 'Boost', components: [ODDS_BOOST, CASINO_PARTIAL] });
    const b = makePromotion({ name: 'Boost', components: [CASINO_PARTIAL, ODDS_BOOST] });
    expect(signatureOf(observed(a))).toBe(signatureOf(observed(b)));
  });

  it('is the name alone for a promotion seen only on a list', () => {
    expect(signatureOf(listed('Toto Լիգա 8'))).toBe('toto լիգա|');
  });
});
