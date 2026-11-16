import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { endpointTextHash, pageTextHash, stripVolatile } from './page-hash.ts';

const page = (id: string): string =>
  readFileSync(new URL(`../../../fixtures/${id}/page.html`, import.meta.url), 'utf8');

// D11 (owner, 2026-11-16): remove only lines that cannot carry a promotion term.
describe('stripVolatile', () => {
  it('removes clock lines', () => {
    expect(stripVolatile('A\n15:39:30 GMT+4\nB')).toBe('A\nB'); // totogaming list
    expect(stripVolatile('A\n00:43:36\nB')).toBe('A\nB'); // vbet list
  });

  it('removes a timestamp line', () => {
    expect(stripVolatile('data: 2026-11-13 15:55:49\nBIG LEAGUE')).toBe('BIG LEAGUE'); // Big League
  });

  it('removes a countdown split over lines and keeps its label', () => {
    // Toto League: "Ակցիայի ավարտ" / 16 / օր / 11 / ժամ / 26
    expect(stripVolatile(['Ակցիայի ավարտ', '16', 'օր', '11', 'ժամ', '26', 'Next'].join('\n'))).toBe(
      'Ակցիայի ավարտ\nNext',
    );
  });

  it('removes one-line countdowns', () => {
    expect(stripVolatile('A\n16 օր 11 ժամ\nB')).toBe('A\nB');
    expect(stripVolatile('A\n2d 4h 10m\nB')).toBe('A\nB');
  });

  it('keeps lines that state promotion terms', () => {
    const terms = [
      '450,000 ֏ ՖՐԻԲԵԹԵՐ',
      'Maximum FreeBet value: 10,000 AMD.',
      'The FreeBet is valid for 72 hours from the time it is credited.',
      '16',
      'Prize',
      'Ends: 2026-11-30 23:59', // a labelled end date is a term
      '20:00', // a draw time; also the static video lengths on Big League ("00:16")
    ].join('\n');
    expect(stripVolatile(terms)).toBe(terms);
  });
});

describe('pageTextHash', () => {
  it('is equal for the same page captured on two days with no change (daznbet list)', () => {
    expect(pageTextHash(page('daznbet.fr-2026-11-13'))).toBe(
      pageTextHash(page('daznbet.fr-2026-11-14')),
    );
  });

  it('differs when promotions changed (totogaming list: sports cards gone on 14-2)', () => {
    expect(pageTextHash(page('totogaming.am-2026-11-13'))).not.toBe(
      pageTextHash(page('totogaming.am-2026-11-14-2')),
    );
  });

  it('ignores a changed clock line', () => {
    const at = (clock: string) => `<html><body><p>Welcome bonus</p><p>${clock}</p></body></html>`;
    expect(pageTextHash(at('15:39:30 GMT+4'))).toBe(pageTextHash(at('00:30:54 GMT+4')));
  });

  it('changes when an amount changes', () => {
    const at = (amount: string) => `<html><body><p>Bonus up to ${amount} AMD</p></body></html>`;
    expect(pageTextHash(at('10,000'))).not.toBe(pageTextHash(at('20,000')));
  });

  it('is a sha256 hex string', () => {
    expect(pageTextHash('<p>x</p>')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('endpointTextHash', () => {
  it('does not depend on key order', () => {
    expect(endpointTextHash({ a: 1, b: [{ c: 2, d: 3 }] })).toBe(
      endpointTextHash({ b: [{ d: 3, c: 2 }], a: 1 }),
    );
  });

  it('changes when a value changes', () => {
    expect(endpointTextHash({ title: 'Bonus 100' })).not.toBe(
      endpointTextHash({ title: 'Bonus 200' }),
    );
  });
});
