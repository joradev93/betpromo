import type { ComponentType } from '@betpromo/domain';
import { OTHER_TYPE, activeTypes, parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { buildInstructions, instructionsHash, parserTypes } from './instructions.ts';
import { BOUNDARY_EXAMPLES, RULES } from './rules.ts';
import { TYPE_DESCRIPTIONS } from './descriptions.ts';
import { PROMOTION_TYPES } from '@betpromo/domain';

const sportsOnly: ReadonlySet<ComponentType> = parserTypes(activeTypes(['sports_betting']));
const all: ReadonlySet<ComponentType> = parserTypes(
  activeTypes(['sports_betting', 'casino', 'live_casino', 'poker', 'bingo']),
);

describe('parserTypes', () => {
  it('adds other to any active subset', () => {
    expect(sportsOnly.has(OTHER_TYPE)).toBe(true);
    expect(sportsOnly.size).toBe(26 + 1);
    expect(all.size).toBe(43 + 1);
  });
});

describe('buildInstructions', () => {
  it('lists every active type with its fields and kinds', () => {
    const text = buildInstructions(sportsOnly);
    expect(text).toContain('acca_boost');
    expect(text).toMatch(/acca_boost[\s\S]*min_legs: count/);
    expect(text).toContain('cashback');
    expect(text).toContain('other');
  });

  it('never offers a type outside the active subset', () => {
    const text = buildInstructions(sportsOnly);
    const offered = text.slice(
      text.indexOf('## Types you may use'),
      text.indexOf('## Fields every'),
    );
    expect(offered).toContain('- acca_boost: ');
    expect(offered).not.toMatch(/^- free_spins:/m);
    expect(offered).not.toMatch(/\bbingo_room_promo\b/);
  });

  it('is byte-identical for the same subset, so the prompt cache and the hash stay stable', () => {
    expect(buildInstructions(sportsOnly)).toBe(
      buildInstructions(new Set([...sportsOnly].reverse())),
    );
    expect(instructionsHash(sportsOnly)).toBe(instructionsHash(new Set([...sportsOnly].reverse())));
    expect(instructionsHash(sportsOnly)).not.toBe(instructionsHash(all));
    expect(instructionsHash(all)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives every offered type its one-line definition', () => {
    const text = buildInstructions(all);
    for (const t of PROMOTION_TYPES) expect(text, t).toContain(TYPE_DESCRIPTIONS[t]);
  });

  it('carries the ratified rules', () => {
    expect(buildInstructions(all)).toContain(RULES);
  });
});

describe('TYPE_DESCRIPTIONS', () => {
  it('defines all 43 types, each in one non-empty line', () => {
    expect(Object.keys(TYPE_DESCRIPTIONS).sort()).toEqual([...PROMOTION_TYPES].sort());
    for (const d of Object.values(TYPE_DESCRIPTIONS)) {
      expect(d.trim()).not.toBe('');
      expect(d).not.toContain('\n');
    }
  });
});

describe('RULES', () => {
  it.each([
    'Never infer',
    'verbatim',
    'levels',
    'choice_group',
    'duration_days',
    'expiry_days',
    'until further notice',
    'multi',
    'page title',
    'the Promotion',
    'most specific type',
    'the whole clause',
    'in the order the page describes them',
    "type's own field",
    'never 0',
  ])('mentions %s', (phrase) => {
    expect(RULES).toContain(phrase);
  });

  it('contains the three ratified boundary examples', () => {
    for (const example of BOUNDARY_EXAMPLES) expect(RULES).toContain(example.text);
  });

  it('gives each boundary example a component list the domain accepts', () => {
    expect(BOUNDARY_EXAMPLES.map((e) => e.components.length)).toEqual([2, 1, 1]);
    for (const e of BOUNDARY_EXAMPLES) {
      expect(() =>
        parsePromotion({ name: 'Example', raw_text: e.text, components: e.components }),
      ).not.toThrow();
    }
  });
});
