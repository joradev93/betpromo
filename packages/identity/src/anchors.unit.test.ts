import { describe, expect, it } from 'vitest';
import { normaliseUrl, promoCodes } from './anchors.ts';

describe('normaliseUrl', () => {
  it('lowercases the host, sorts the query and drops the hash and the trailing slash', () => {
    expect(
      normaliseUrl('https://Promos.www.Adjarabet.am/bigleague/?lang=en&device=desktop#x'),
    ).toBe('https://promos.www.adjarabet.am/bigleague?device=desktop&lang=en');
  });

  it('keeps a query that names a different promotion (totogaming welcome-bonus tabs)', () => {
    const base = 'https://totogaming.am/hy/sections/promotion/welcome-bonus';
    expect(normaliseUrl(`${base}?tab=sport`)).not.toBe(normaliseUrl(`${base}?tab=casino`));
  });

  it('drops tracking parameters', () => {
    expect(normaliseUrl('https://a.com/p?utm_source=x&utm_medium=y&gclid=1&fbclid=2&id=7')).toBe(
      'https://a.com/p?id=7',
    );
  });

  it('decodes the percent-encoded path', () => {
    expect(normaliseUrl('https://www.vbet.am/hy/promotions/all/1068199/%C2%AB%D5%A1%C2%BB')).toBe(
      'https://www.vbet.am/hy/promotions/all/1068199/«ա»',
    );
  });

  it('returns a string that is not a URL trimmed', () => {
    expect(normaliseUrl('  not a url ')).toBe('not a url');
  });
});

describe('promoCodes', () => {
  it('finds a code after "code"', () => {
    expect(promoCodes('Use code WELCOME100 at sign-up')).toEqual(['WELCOME100']);
  });

  it('finds a French "code promo"', () => {
    expect(promoCodes('Saisis le code promo: DAZN50 avant ton dépôt')).toEqual(['DAZN50']);
  });

  it('finds nothing in ordinary terms', () => {
    expect(promoCodes('The FreeBet is valid for 72 hours from the time it is credited.')).toEqual(
      [],
    );
  });

  it('does not read words after "code" as a code', () => {
    expect(promoCodes('NO PROMO CODE NEEDED')).toEqual([]);
    expect(promoCodes('Unicode TEST characters')).toEqual([]);
    expect(promoCodes('Code requis: aucun')).toEqual([]);
  });

  it('needs a letter in the code', () => {
    expect(promoCodes('code 123456')).toEqual([]);
  });
});
