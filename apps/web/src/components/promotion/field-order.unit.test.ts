/**
 * One order of fields for every promotion view on the line page (owner request, 2026-12-03): your
 * promotion, a competitor's and the draft list the same terms in the same places, so switching tabs
 * shows the differences. Key terms a promotion does not state keep their place.
 */
import type { Component, ParsedPromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { componentFieldsOf, levelFieldsOf, offerFieldsOf } from './field-order.ts';

const component = (fields: Record<string, unknown>): Component =>
  ({ vertical: 'casino', logic: {}, ...fields }) as unknown as Component;

describe('field order', () => {
  it('lists the whole offer in one order, keeping missing dates in place', () => {
    const promotion = {
      name: 'A',
      raw_text: 'A',
      verticals: ['casino'],
      components: [],
      currency: 'AMD',
      min_deposit: 1000,
      ends_on: '2026-12-31',
    } as unknown as ParsedPromotion;
    expect(offerFieldsOf(promotion)).toEqual([
      { field: 'starts_on' },
      { field: 'ends_on', value: '2026-12-31' },
      { field: 'min_deposit', value: 1000 },
      { field: 'currency', value: 'AMD' },
    ]);
  });

  it('lists component values in catalogue order, never in stored key order', () => {
    const a = component({ max_win: 3000, wagering_requirement: 5, eligible_games: ['Slots'] });
    const b = component({ eligible_games: ['Slots'], wagering_requirement: 5, max_win: 3000 });
    expect(componentFieldsOf(a)).toEqual(componentFieldsOf(b));
    const fields = componentFieldsOf(a).map((f) => f.field);
    expect(fields.indexOf('wagering_requirement')).toBeLessThan(fields.indexOf('max_win'));
  });

  it('keeps each missing key term in its place, and none that the levels state', () => {
    const plain = componentFieldsOf(component({ wagering_requirement: 5 }));
    expect(plain.filter((f) => !('value' in f)).map((f) => f.field)).toEqual([
      'expiry_days',
      'eligible_games',
      'max_stake',
    ]);
    const levelled = componentFieldsOf(
      component({
        levels: [
          { condition: 'First', expiry_days: 7 },
          { condition: 'Second', expiry_days: 7 },
        ],
      }),
    );
    expect(levelled.map((f) => f.field)).not.toContain('expiry_days');
    expect(levelled.map((f) => f.field)).not.toContain('levels');
  });

  it('lists a level in catalogue order, without its condition', () => {
    expect(
      levelFieldsOf({ condition: 'First', max_win: 3000, wagering_requirement: 5 }).map(
        (f) => f.field,
      ),
    ).toEqual(['wagering_requirement', 'max_win']);
  });
});
