import { COMPONENT_FIELD_NAMES, FIELD_KINDS } from '@betpromo/domain';
import type { DiffItem } from '@betpromo/identity';
import { PROMOTION_FIELDS } from '@betpromo/identity';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POLICY,
  PROMOTION_FIELD_KIND,
  isSignificant,
  parsePolicy,
  verdictFor,
} from './significance.ts';

const changed = (field: string, from: unknown, to: unknown): DiffItem => ({
  kind: 'changed',
  promotion_id: 'p-0001',
  field,
  from,
  to,
});

// Spec stage 16: "a wagering change is worth waking up for; a changed headline is not."
// Owner decision D1 (2026-11-16) fixes the rest of the policy.
describe('isSignificant', () => {
  it('a reworded headline is not significant', () => {
    expect(isSignificant(changed('name', 'Turbo Start', 'Turbo Start!'))).toBe(false);
  });

  it('a wagering requirement change is significant', () => {
    expect(isSignificant(changed('wagering_requirement', 35, 25))).toBe(true);
  });

  it('presence changes are always significant', () => {
    const component = { row: 'odds_boost', vertical: 'sports' } as const;
    const items: DiffItem[] = [
      { kind: 'new', promotion_id: 'p', name: 'A' },
      { kind: 'expired', promotion_id: 'p', name: 'A' },
      { kind: 'component_added', promotion_id: 'p', component: { ...component, index: 0 } },
      { kind: 'component_removed', promotion_id: 'p', component: { ...component, index: 0 } },
    ];
    for (const item of items) expect(isSignificant(item)).toBe(true);
  });

  it('a value that is newly stated is judged by its field', () => {
    expect(
      isSignificant({ kind: 'changed', promotion_id: 'p', field: 'ends_on', to: '2026-12-31' }),
    ).toBe(true);
    expect(
      isSignificant({ kind: 'changed', promotion_id: 'p', field: 'conditions', to: 'x' }),
    ).toBe(false);
  });
});

describe('verdictFor', () => {
  it('follows D1', () => {
    expect(verdictFor('terms_url')).toBe('quiet');
    expect(verdictFor('eligible_games')).toBe('quiet');
    expect(verdictFor('country_restrictions')).toBe('quiet');
    expect(verdictFor('logic.effect')).toBe('alert');
    expect(verdictFor('logic.reward_form')).toBe('alert');
    expect(verdictFor('levels')).toBe('alert');
    expect(verdictFor('ends_on')).toBe('alert');
    expect(verdictFor('min_deposit')).toBe('alert');
    expect(verdictFor('boost_ladder')).toBe('alert');
    expect(verdictFor('max_win')).toBe('alert');
  });

  it('resolves every component and promotion field', () => {
    for (const field of [...COMPONENT_FIELD_NAMES, ...PROMOTION_FIELDS]) {
      expect(['alert', 'quiet']).toContain(verdictFor(field));
    }
  });

  it('rejects a field it does not know', () => {
    expect(() => verdictFor('no_such_field')).toThrow('unknown field "no_such_field"');
  });
});

describe('PROMOTION_FIELD_KIND', () => {
  it('covers exactly the promotion-level fields the diff engine reports', () => {
    expect(Object.keys(PROMOTION_FIELD_KIND).sort()).toEqual([...PROMOTION_FIELDS].sort());
  });
});

describe('the policy file', () => {
  it('names a verdict for every field kind', () => {
    expect(Object.keys(DEFAULT_POLICY.kinds).sort()).toEqual([...FIELD_KINDS].sort());
  });

  it('is rejected when a field kind is missing', () => {
    const kinds: Record<string, string> = { ...DEFAULT_POLICY.kinds };
    delete kinds['money'];
    expect(() => parsePolicy({ ...DEFAULT_POLICY, kinds })).toThrow();
  });

  it('is rejected when "always" is not the four presence changes', () => {
    expect(() => parsePolicy({ ...DEFAULT_POLICY, always: ['new'] })).toThrow();
  });
});

// Review minor M5: a key in "fields" is a real field, "levels", "logic.*" or one logic question.
describe('the policy file: field keys', () => {
  it('rejects a key that is not a field', () => {
    expect(() =>
      parsePolicy({ ...DEFAULT_POLICY, fields: { ...DEFAULT_POLICY.fields, levelz: 'alert' } }),
    ).toThrow('levelz');
  });

  it('accepts a known field and applies it over its kind', () => {
    const policy = parsePolicy({
      ...DEFAULT_POLICY,
      fields: { ...DEFAULT_POLICY.fields, eligible_games: 'alert' },
    });
    expect(verdictFor('eligible_games', policy)).toBe('alert');
  });

  it('a single logic question overrides logic.*', () => {
    const policy = parsePolicy({
      ...DEFAULT_POLICY,
      fields: { ...DEFAULT_POLICY.fields, 'logic.effect': 'quiet' },
    });
    expect(verdictFor('logic.effect', policy)).toBe('quiet');
    expect(verdictFor('logic.reward_form', policy)).toBe('alert');
  });

  it('rejects an unknown logic question', () => {
    expect(() =>
      parsePolicy({
        ...DEFAULT_POLICY,
        fields: { ...DEFAULT_POLICY.fields, 'logic.nope': 'quiet' },
      }),
    ).toThrow('logic.nope');
  });
});
