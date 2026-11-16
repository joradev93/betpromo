/**
 * Owner decision D15 (2026-11-16, review I4): a manifest is stored per domain and records the
 * verticals its reconnaissance read. It is "ready to scan" for another operator only when it
 * covers that operator's verticals.
 */
import { describe, expect, it } from 'vitest';
import { sampleManifest } from '../test/sample.ts';
import { parseManifest } from './schema.ts';
import { covers, widensScope } from './scope.ts';

describe('scope of a manifest (D15)', () => {
  it('is required and holds verticals', () => {
    const withoutScope: Record<string, unknown> = { ...sampleManifest() };
    delete withoutScope['scope'];
    expect(() => parseManifest(withoutScope)).toThrow(/scope/);
    expect(() => parseManifest({ ...sampleManifest(), scope: [] })).toThrow(/scope/);
    expect(() => parseManifest({ ...sampleManifest(), scope: ['lottery'] })).toThrow(/scope/);
  });

  it('covers an operator whose verticals were read', () => {
    const m = sampleManifest({
      scope: ['casino', 'multi'],
      skipped: [{ label: 'Sport', vertical: 'sports', reason: 'inactive_vertical' }],
    });
    expect(covers(m, new Set(['casino', 'multi']))).toBe(true);
  });

  it('does not cover an operator whose vertical had a tab that was skipped', () => {
    const m = sampleManifest({
      scope: ['casino', 'multi'],
      skipped: [{ label: 'Sport', vertical: 'sports', reason: 'inactive_vertical' }],
    });
    expect(covers(m, new Set(['sports', 'virtuals', 'multi']))).toBe(false);
  });

  it('covers any operator when the site had nothing to skip (one list, no tabs)', () => {
    const m = sampleManifest({ scope: ['casino', 'multi'], skipped: [] });
    expect(covers(m, new Set(['sports', 'virtuals', 'multi']))).toBe(true);
  });

  it('a new reconnaissance may not narrow the stored scope', () => {
    const stored = sampleManifest({ scope: ['casino', 'sports', 'multi'] });
    expect(widensScope(stored, sampleManifest({ scope: ['casino', 'multi'] }))).toEqual(['sports']);
    expect(
      widensScope(stored, sampleManifest({ scope: ['casino', 'sports', 'poker', 'multi'] })),
    ).toEqual([]);
    expect(widensScope(undefined, sampleManifest({ scope: ['casino', 'multi'] }))).toEqual([]);
  });
});
