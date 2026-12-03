/** The calculator's Apply input, checked before anything is written (owner decision, 2026-12-03). */
import { describe, expect, it } from 'vitest';
import { parseApplyInput, patchOf, stillAsSeen } from './apply-input.ts';

const good = {
  vertical: 'casino',
  row: 'deposit_offer',
  form: 'bonus',
  draftId: 'd1',
  message: 'Apply from the calculator: Level 2 · Wagering requirement 5x → 4x.',
  changes: [{ at: 0, level: 1, field: 'wagering_requirement', value: 4, from: 5 }],
};

describe('parseApplyInput', () => {
  it('reads a well-formed apply', () => {
    expect(parseApplyInput(good)?.changes).toEqual([
      { at: 0, level: 1, field: 'wagering_requirement', value: 4, from: 5 },
    ]);
  });

  it('refuses no changes, a field the calculator does not offer, and a negative value', () => {
    expect(parseApplyInput({ ...good, changes: [] })).toBeUndefined();
    expect(
      parseApplyInput({ ...good, changes: [{ at: 0, field: 'name', value: 1 }] }),
    ).toBeUndefined();
    expect(
      parseApplyInput({ ...good, changes: [{ at: 0, field: 'max_win', value: -1 }] }),
    ).toBeUndefined();
    expect(parseApplyInput(null)).toBeUndefined();
  });
});

describe('patchOf and stillAsSeen', () => {
  const changes = parseApplyInput(good)?.changes ?? [];

  it('makes one set operation per change', () => {
    expect(patchOf(changes)).toEqual({
      ops: [{ op: 'set', at: 0, level: 1, field: 'wagering_requirement', value: 4 }],
    });
  });

  it('refuses a draft that changed since the calculator opened', () => {
    const levels = (w: number) => ({
      components: [{ levels: [{ wagering_requirement: 5 }, { wagering_requirement: w }] }],
    });
    expect(stillAsSeen(levels(5), changes)).toBe(true);
    expect(stillAsSeen(levels(6), changes)).toBe(false);
  });
});
