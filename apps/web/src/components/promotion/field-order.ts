/**
 * One order of fields for every promotion view on the line page (owner request, 2026-12-03): the
 * operator's promotion, a competitor's and the draft list the same terms in the same places, so
 * switching tabs shows the differences at once. Values in catalogue order (`COMPONENT_FIELD_NAMES`),
 * never in the order a promotion happens to store them. A key term a promotion does not state keeps
 * its place with no value: each view says "not stated" or "Not set" there.
 */
import type { Component, ParsedPromotion } from '@betpromo/domain';
import { COMPONENT_FIELD_NAMES } from '@betpromo/domain';

/** Terms of the whole offer, in this order: dates, who can take it, where, in what money. */
export const OFFER_FIELDS = [
  'starts_on',
  'ends_on',
  'new_customers_only',
  'min_deposit',
  'country_restrictions',
  'currency',
] as const;

/** Key terms an operator expects in every offer (second user test, 2026-12-02). */
export const KEY_OFFER_TERMS: readonly string[] = ['starts_on', 'ends_on'];
export const KEY_COMPONENT_TERMS: readonly string[] = [
  'expiry_days',
  'eligible_games',
  'max_stake',
];

/** A field in its place: with its value, or without one for a key term that is not stated. */
export interface OrderedField {
  readonly field: string;
  readonly value?: unknown;
}

type Fields = Readonly<Record<string, unknown>>;

export function offerFieldsOf(promotion: ParsedPromotion): OrderedField[] {
  const stated = promotion as unknown as Fields;
  return OFFER_FIELDS.flatMap((field) => {
    const value = stated[field];
    if (value !== undefined) return [{ field, value }];
    return KEY_OFFER_TERMS.includes(field) ? [{ field }] : [];
  });
}

/**
 * The value fields of a component in catalogue order, with each key term it states neither itself
 * nor in every one of its levels in its place. Its levels show apart (`levelFieldsOf`).
 */
export function componentFieldsOf(component: Component): OrderedField[] {
  const stated = component as unknown as Fields;
  const levels = (component.levels ?? []) as readonly Fields[];
  const inLevels = (field: string) =>
    levels.length > 0 && levels.every((level) => level[field] !== undefined);
  return COMPONENT_FIELD_NAMES.flatMap((field): OrderedField[] => {
    const value = stated[field];
    if (value !== undefined) return [{ field, value }];
    return KEY_COMPONENT_TERMS.includes(field) && !inLevels(field) ? [{ field }] : [];
  });
}

/** The values of one level in catalogue order; its condition is its heading. */
export function levelFieldsOf(level: Fields): OrderedField[] {
  return COMPONENT_FIELD_NAMES.flatMap((field) => {
    const value = level[field];
    return value === undefined ? [] : [{ field, value }];
  });
}
