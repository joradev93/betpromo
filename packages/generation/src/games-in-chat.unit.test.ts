/**
 * Eligible games set from the chat (owner decision 2026-12-02, after the third user test). The
 * one text value a chat change may write: a short list of game names, each in the operator's own
 * words, after the assistant showed the exact list and the operator said yes.
 */
import { describe, expect, it } from 'vitest';
import { notOperatorWords } from './agent/own-words.ts';
import { applyPatch } from './patch.ts';
import { whyRefused } from './chat.ts';
import { promo, DEPOSIT_BONUS } from './test-support.ts';

const offer = promo('Alpha welcome', 'casino', DEPOSIT_BONUS, { match_percent: 100 });
const set = (value: unknown, level?: number) => ({
  ops: [
    {
      op: 'set' as const,
      at: 0,
      ...(level === undefined ? {} : { level }),
      field: 'eligible_games',
      value,
    },
  ],
});

describe('eligible games in a chat change', () => {
  it('sets a short list of game names', () => {
    const changed = applyPatch(offer, set(['Slots', 'Pragmatic Play slots']));
    expect((changed.components[0] as { eligible_games?: string[] }).eligible_games).toEqual([
      'Slots',
      'Pragmatic Play slots',
    ]);
    expect(changed.raw_text).toContain('Slots');
  });

  it('refuses an empty list, a long name, or too many names', () => {
    expect(() => applyPatch(offer, set([]))).toThrow();
    expect(() => applyPatch(offer, set(['x'.repeat(61)]))).toThrow();
    expect(() =>
      applyPatch(offer, set(Array.from({ length: 21 }, (_, i) => `Game ${String(i)}`))),
    ).toThrow();
  });

  it('says how to give the games when the value is not a list', () => {
    expect(whyRefused(offer, set('Slots, Pragmatic Play slots'))).toBe(
      'Eligible games: give a list of 1 to 20 game names, one item per game, each at most 60 characters.',
    );
  });

  it('still refuses every other text field', () => {
    expect(() =>
      applyPatch(offer, { ops: [{ op: 'set', at: 0, field: 'conditions', value: 'Free money' }] }),
    ).toThrow();
  });
});

describe('notOperatorWords', () => {
  const said = ['Make it valid for slots only, please.', 'yes'];

  it('accepts names the operator wrote, in any case', () => {
    expect(notOperatorWords(set(['Slots']), said)).toEqual([]);
  });

  it('names every game the operator never wrote', () => {
    expect(notOperatorWords(set(['Slots', 'Live casino']), said)).toEqual(['Live casino']);
  });

  it('ignores changes that set no games', () => {
    expect(
      notOperatorWords({ ops: [{ op: 'set', at: 0, field: 'match_percent', value: 120 }] }, said),
    ).toEqual([]);
  });
});
