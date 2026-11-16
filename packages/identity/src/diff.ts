/**
 * Field-level diff of one matched pair (phase S04: new / changed(field, from, to) / expired /
 * component added / component removed). One item is one diff (owner decision D6); raw_text,
 * evidence and the derived verticals never produce an item.
 */
import type { Component, ParsedPromotion, PromotionRecord } from '@betpromo/domain';
import { LOGIC_QUESTION_NAMES, rowOf } from '@betpromo/domain';
import { matchComponents } from './components.ts';
import { stableStringify } from './stable-json.ts';
import type { ComponentRef, DiffItem, Observation } from './types.ts';

/** Promotion-level fields, in report order. A test keeps this list equal to the schema's. */
export const PROMOTION_FIELDS = [
  'name',
  'terms_url',
  'min_deposit',
  'currency',
  'new_customers_only',
  'country_restrictions',
  'starts_on',
  'ends_on',
] as const;

export function diffPair(record: PromotionRecord, obs: Observation): DiffItem[] {
  const id = record.id;
  const before = record.promotion;
  const after = obs.promotion;
  if (after === undefined) {
    // A list card: presence only once the promotion's own page has been read.
    if (before !== undefined || record.name === obs.name) return [];
    return [{ kind: 'changed', promotion_id: id, field: 'name', from: record.name, to: obs.name }];
  }
  if (before === undefined) {
    return after.components.map((c, index) => ({
      kind: 'component_added',
      promotion_id: id,
      component: { ...ref(c), index },
    }));
  }
  return diffPromotions(id, before, after);
}

function diffPromotions(id: string, before: ParsedPromotion, after: ParsedPromotion): DiffItem[] {
  const items: DiffItem[] = [];
  for (const field of PROMOTION_FIELDS) {
    const change = compare(before[field], after[field]);
    if (change !== undefined) items.push({ kind: 'changed', promotion_id: id, field, ...change });
  }
  const match = matchComponents(before.components, after.components);
  for (const [i, j] of match.pairs) {
    const a = before.components[i] as Component;
    const b = after.components[j] as Component;
    const component = { ...ref(b), index: j };
    for (const field of componentFields(a, b)) {
      const change = compare(valueOf(a, field), valueOf(b, field));
      if (change !== undefined) {
        items.push({ kind: 'changed', promotion_id: id, field, component, ...change });
      }
    }
  }
  for (const j of match.added) {
    const c = after.components[j] as Component;
    items.push({ kind: 'component_added', promotion_id: id, component: { ...ref(c), index: j } });
  }
  for (const i of match.removed) {
    const c = before.components[i] as Component;
    items.push({ kind: 'component_removed', promotion_id: id, component: { ...ref(c), index: i } });
  }
  return items;
}

const ref = (c: Component): ComponentRef => ({ row: rowOf(c.logic), vertical: c.vertical });

/** Value fields of either side plus every logic question, sorted by name. */
function componentFields(a: Component, b: Component): string[] {
  const fields = new Set<string>(LOGIC_QUESTION_NAMES.map((q) => `logic.${q}`));
  for (const c of [a, b]) {
    for (const f of Object.keys(c)) if (f !== 'logic' && f !== 'vertical') fields.add(f);
  }
  return [...fields].sort();
}

/** A logic answer is compared by its value only; its evidence never makes a diff (D6). */
function valueOf(c: Component, field: string): unknown {
  if (field.startsWith('logic.')) {
    const q = field.slice('logic.'.length) as keyof Component['logic'];
    return c.logic[q]?.value;
  }
  return (c as Readonly<Record<string, unknown>>)[field];
}

/** Undefined when equal; otherwise the sides that are stated. */
function compare(from: unknown, to: unknown): { from?: unknown; to?: unknown } | undefined {
  if (stableStringify(from) === stableStringify(to)) return undefined;
  return { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
}
