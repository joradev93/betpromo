import { describe, expect, it } from 'vitest';
import { nameTokens, normaliseName } from './normalise.ts';

// docs/promotion-identity.md, tier 2: lowercase, strip punctuation, strip all numbers and
// currency amounts.
describe('normaliseName', () => {
  it('reduces "£100 Welcome Bonus" and "Welcome Bonus up to £200" to "welcome bonus"', () => {
    expect(normaliseName('£100 Welcome Bonus')).toBe('welcome bonus');
    expect(normaliseName('Welcome Bonus up to £200')).toBe('welcome bonus');
  });

  it('strips a French amount phrase and the asterisk', () => {
    expect(normaliseName("JUSQU'À 100€ EN BONUSBETS*")).toBe('en bonusbets');
  });

  it('lowercases Armenian and strips guillemets', () => {
    expect(normaliseName('«ՓԱՈւԵՐՖՈւԼԼ ԱՆԻՎ»')).toBe('փաուերֆուլլ անիվ');
  });

  it('strips a bare number and an amount with dot separators and a currency letter', () => {
    expect(normaliseName('Toto Լիգա 8')).toBe('toto լիգա');
    expect(normaliseName('2.950.000Դ Անվճար')).toBe('անվճար');
  });

  it('strips an Armenian "up to" amount', () => {
    expect(normaliseName('Բոնուս մինչև 100,000 ֏')).toBe('բոնուս');
  });
});

describe('nameTokens', () => {
  it('splits the normalised name into words', () => {
    expect(nameTokens('£100 Welcome Bonus!')).toEqual(['welcome', 'bonus']);
    expect(nameTokens('100')).toEqual([]);
  });
});
