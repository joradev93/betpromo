/**
 * Tier 3 (docs/promotion-identity.md): on leftovers only, row and vertical are a hard gate, then
 * a score from name tokens, raw_text and field overlap. Owner decisions D1 and D2 (2026-11-16):
 * code scoring only, no model call; at or above SAME_AT the pair is the same promotion; from
 * PROVISIONAL_AT up it is "same, changed", provisional (decision 40 leans to "same").
 */
import type { Component, ParsedPromotion, PromotionRecord } from '@betpromo/domain';
import { rowOf } from '@betpromo/domain';
import { nameTokens } from './normalise.ts';
import { rejected } from './signature.ts';
import { stableStringify } from './stable-json.ts';
import type { Observation } from './types.ts';

export const SAME_AT = 0.6;
export const PROVISIONAL_AT = 0.3;

const WEIGHTS = { name: 0.5, raw_text: 0.3, fields: 0.2 } as const;

/**
 * Passes when either side has no components yet (seen only on a list), or some pair of
 * components has the same vertical and the same row, `unclassified` on either side passing the
 * row check (G10 note in docs/promotion-identity.md). A rejected pair never passes.
 */
export function passesGate(record: PromotionRecord, obs: Observation): boolean {
  if (rejected(record, obs)) return false;
  const before = record.promotion?.components ?? [];
  const after = obs.promotion?.components ?? [];
  if (before.length === 0 || after.length === 0) return true;
  return before.some((a) => after.some((b) => componentsCompatible(a, b)));
}

export function componentsCompatible(a: Component, b: Component): boolean {
  if (a.vertical !== b.vertical) return false;
  const ra = rowOf(a.logic);
  const rb = rowOf(b.logic);
  return ra === rb || ra === 'unclassified' || rb === 'unclassified';
}

/** 0..1, a weighted mean of the parts both sides have; weights re-normalised over those parts. */
export function similarity(record: PromotionRecord, obs: Observation): number {
  const parts: [number, number][] = [];
  const obsTokens = nameTokens(obs.name);
  const names = [record.name, ...record.known_names];
  parts.push([WEIGHTS.name, Math.max(...names.map((n) => jaccard(nameTokens(n), obsTokens)))]);
  const before = record.promotion;
  const after = obs.promotion;
  if (before !== undefined && after !== undefined) {
    parts.push([WEIGHTS.raw_text, jaccard(words(before.raw_text), words(after.raw_text))]);
    parts.push([WEIGHTS.fields, jaccard(fieldItems(before), fieldItems(after))]);
  }
  const total = parts.reduce((sum, [w]) => sum + w, 0);
  return parts.reduce((sum, [w, s]) => sum + w * s, 0) / total;
}

/** Empty against empty is 0: nothing to compare is not evidence of sameness. */
function jaccard(a: readonly string[], b: readonly string[]): number {
  const sa = new Set(a);
  const sb = new Set(b);
  const union = new Set([...sa, ...sb]).size;
  if (union === 0) return 0;
  return [...sa].filter((x) => sb.has(x)).length / union;
}

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w !== '');

const IGNORED = new Set(['name', 'raw_text', 'verticals', 'components']);

/** Every stated value as "where=value": promotion fields, component fields, logic answers. */
function fieldItems(p: ParsedPromotion): string[] {
  const items: string[] = [];
  for (const [field, value] of Object.entries(p)) {
    if (!IGNORED.has(field)) items.push(`${field}=${stableStringify(value)}`);
  }
  for (const c of p.components) {
    for (const [field, value] of Object.entries(c)) {
      if (field === 'vertical') continue;
      if (field === 'logic') {
        for (const [q, answer] of Object.entries(c.logic)) {
          items.push(`${c.vertical}.logic.${q}=${String(answer?.value)}`);
        }
      } else {
        items.push(`${c.vertical}.${field}=${stableStringify(value)}`);
      }
    }
  }
  return items;
}
