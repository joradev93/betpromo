/**
 * Levels in chat (owner decision 2026-12-03, after user test 8: "I can't set three deposits in
 * this draft"). A chat change may turn a part into levels, add a level and remove one, through the
 * same typed patch as every other change (decision 32).
 */
import { describe, expect, it } from 'vitest';
import { recordEdits } from './chat.ts';
import { applyPatch, touched } from './patch.ts';
import type { Patch } from './patch.ts';
import { DEPOSIT_BONUS, promo } from './test-support.ts';
import { parseToolInput } from './agent/tools.ts';
import { notOperatorWords } from './agent/own-words.ts';

type Fields = Record<string, unknown>;

const flat = promo(
  'Draft',
  'casino',
  DEPOSIT_BONUS,
  { match_percent: 100, max_bonus: 5000, wagering_requirement: 5 },
  { currency: 'AMD' },
);

const levelsOf = (p: ReturnType<typeof applyPatch>): Fields[] =>
  (p.components[0] as unknown as Fields)['levels'] as Fields[];

const THREE: Patch = {
  ops: [
    {
      op: 'set_levels',
      at: 0,
      levels: [
        { condition: 'Deposit 1', values: { match_percent: 100, max_bonus: 5000 } },
        { condition: 'Deposit 2', values: { match_percent: 120, max_bonus: 10000 } },
        { condition: 'Deposit 3', values: { match_percent: 150, max_bonus: 20000 } },
      ],
    },
  ],
};

describe('level operations', () => {
  it('turns a part into levels, and the values the levels set leave the part', () => {
    const changed = applyPatch(flat, THREE);
    const part = changed.components[0] as unknown as Fields;
    expect(levelsOf(changed).map((l) => [l['condition'], l['match_percent']])).toEqual([
      ['Deposit 1', 100],
      ['Deposit 2', 120],
      ['Deposit 3', 150],
    ]);
    expect(part['match_percent']).toBeUndefined();
    expect(part['max_bonus']).toBeUndefined();
    // A value no level sets stays on the part.
    expect(part['wagering_requirement']).toBe(5);
    expect(changed.raw_text).toContain('Deposit 3');
  });

  // "Wagering 4x on the first deposit only" (2026-12-04): a value the part sets moves into the
  // levels in one change, each level with its own.
  it('gives one level its own value of a field the part sets', () => {
    const three = applyPatch(flat, THREE);
    const own = applyPatch(three, {
      ops: [
        { op: 'remove', at: 0, field: 'wagering_requirement' },
        { op: 'set', at: 0, level: 0, field: 'wagering_requirement', value: 4 },
        { op: 'set', at: 0, level: 1, field: 'wagering_requirement', value: 5 },
        { op: 'set', at: 0, level: 2, field: 'wagering_requirement', value: 5 },
      ],
    });
    expect(levelsOf(own).map((l) => l['wagering_requirement'])).toEqual([4, 5, 5]);
    expect((own.components[0] as unknown as Fields)['wagering_requirement']).toBeUndefined();
  });

  it('adds a level after the last one', () => {
    const three = applyPatch(flat, THREE);
    const four = applyPatch(three, {
      ops: [
        {
          op: 'add_level',
          at: 0,
          condition: 'Deposit 4',
          values: { match_percent: 200, max_bonus: 30000 },
        },
      ],
    });
    expect(levelsOf(four).map((l) => l['condition'])).toEqual([
      'Deposit 1',
      'Deposit 2',
      'Deposit 3',
      'Deposit 4',
    ]);
  });

  it('removes a level, and with one left puts its values back on the part', () => {
    const three = applyPatch(flat, THREE);
    const two = applyPatch(three, { ops: [{ op: 'remove_level', at: 0, level: 1 }] });
    expect(levelsOf(two).map((l) => l['condition'])).toEqual(['Deposit 1', 'Deposit 3']);
    const one = applyPatch(two, { ops: [{ op: 'remove_level', at: 0, level: 1 }] });
    const part = one.components[0] as unknown as Fields;
    expect(part['levels']).toBeUndefined();
    expect(part['match_percent']).toBe(100);
    expect(part['max_bonus']).toBe(5000);
  });

  it('refuses a level change that is not well formed', () => {
    const three = applyPatch(flat, THREE);
    // A level must set the same values as the others.
    expect(() =>
      applyPatch(three, {
        ops: [{ op: 'add_level', at: 0, condition: 'Deposit 4', values: { match_percent: 200 } }],
      }),
    ).toThrow();
    // Only values a chat change may write, never free text.
    expect(() =>
      applyPatch(flat, {
        ops: [
          {
            op: 'set_levels',
            at: 0,
            levels: [
              { condition: 'A', values: { name: 'x' } },
              { condition: 'B', values: { name: 'y' } },
            ],
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      applyPatch(flat, { ops: [{ op: 'set_levels', at: 0, levels: [] }] } as unknown as Patch),
    ).toThrow();
    expect(() => applyPatch(flat, { ops: [{ op: 'remove_level', at: 0, level: 0 }] })).toThrow();
  });

  it('says which part a level change touches', () => {
    expect(touched(THREE)).toEqual(['0.levels']);
  });
});

describe('level operations: reasons, tool input, own words', () => {
  it('records each value of a new level as set in chat', () => {
    const reasons = recordEdits([], THREE, flat);
    const second = reasons.filter((r) => r.level === 1);
    expect(second.map((r) => [r.kind, r.field])).toEqual([
      ['edited', 'match_percent'],
      ['edited', 'max_bonus'],
    ]);
    expect(second[0]?.text).toContain('you set it in chat');
  });

  it('moves the reasons of the levels after a removed one down', () => {
    const three = applyPatch(flat, THREE);
    const before = recordEdits([], THREE, flat);
    const after = recordEdits(before, { ops: [{ op: 'remove_level', at: 0, level: 0 }] }, three);
    expect(after.some((r) => r.level === 2)).toBe(false);
    expect(after.filter((r) => r.level === 0 && r.field === 'match_percent')[0]).toMatchObject({
      value: 120,
    });
  });

  it('reads a level change from the chat model', () => {
    const parsed = parseToolInput('propose_change', {
      patch: {
        ops: [
          {
            op: 'add_level',
            at: 0,
            condition: 'Deposit 4',
            // The tool sends a level's values as field and value pairs (strict tools, 2026-12-04).
            values: [
              { field: 'match_percent', value: 200 },
              { field: 'max_bonus', value: 30000 },
            ],
          },
        ],
      },
      summary: 'Add a fourth deposit',
    });
    expect(parsed.ok).toBe(true);
  });

  it("takes a level's name only from the operator's words or as Deposit N / Level N", () => {
    const named: Patch = {
      ops: [
        {
          op: 'set_levels',
          at: 0,
          levels: [
            { condition: 'Deposit 1', values: { match_percent: 100 } },
            { condition: 'Golden weekend', values: { match_percent: 150 } },
          ],
        },
      ],
    };
    expect(notOperatorWords(named, ['make 2 levels'])).toEqual(['Golden weekend']);
    expect(notOperatorWords(named, ['call the second one Golden weekend'])).toEqual([]);
  });
});
