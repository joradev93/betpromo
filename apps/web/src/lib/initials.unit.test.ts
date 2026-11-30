import { describe, expect, it } from 'vitest';
import { initialsOf } from './initials.ts';

describe('initialsOf', () => {
  it('takes the first letters of up to two words, upper-case', () => {
    expect(initialsOf('Acme Bet Group')).toBe('AB');
    expect(initialsOf('northbet')).toBe('N');
    expect(initialsOf('  BetPromoAI ')).toBe('B');
  });
});
