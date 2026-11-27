/**
 * Reading a ParsedPromotion for a rule. A template reads only what is stated (CLAUDE.md rule 2):
 * an absent field is "not stated", never 0 and never false.
 */
import type { Component, Level, ParsedPromotion } from '@betpromo/domain';
import type { Rule } from './rule.ts';

/** The components a rule looks at: those in its verticals. */
export function componentsInScope(rule: Rule, promotion: ParsedPromotion): readonly Component[] {
  const { verticals } = rule;
  if (verticals === 'all') return promotion.components;
  return promotion.components.filter((c) => verticals.includes(c.vertical));
}

/**
 * The parts of a component: each of its levels with the component's own fields, or the component
 * alone. A field is never set both on a component and in its levels (S03 contract).
 */
export function partsOf(component: Component): readonly Readonly<Record<string, unknown>>[] {
  const { levels, ...own } = component;
  if (levels === undefined) return [own];
  return levels.map((level: Level) => ({ ...own, ...level }));
}

const get = (record: object, key: string): unknown => (record as Record<string, unknown>)[key];

/**
 * A field of a component or of one part of it: a value field, or `logic.<question>` for the
 * value of that logic answer.
 */
export function valueIn(record: object, field: string): unknown {
  if (field.startsWith('logic.')) {
    const logic = get(record, 'logic');
    const answer =
      typeof logic === 'object' && logic !== null ? get(logic, field.slice(6)) : undefined;
    return typeof answer === 'object' && answer !== null ? get(answer, 'value') : undefined;
  }
  return get(record, field);
}

export const componentValue = (component: Component, field: string): unknown =>
  valueIn(component, field);

/** True when the component states the field itself, or every one of its levels does. */
export function componentStates(component: Component, field: string): boolean {
  if (componentValue(component, field) !== undefined) return true;
  const { levels } = component;
  return levels !== undefined && levels.every((level) => get(level, field) !== undefined);
}

export function promotionValue(promotion: ParsedPromotion, field: string): unknown {
  return get(promotion, field);
}
