/**
 * Two-pass consensus (S03, owner decision 2026-11-27): the page is parsed twice, independently, and
 * only what both passes state is kept. A model that states a field in one pass and not in the other
 * is not sure of it; keeping it would be inferring (CLAUDE.md rule 2). Measured offline on the full
 * runs F1 and F2: invented fields 9 and 19 → 0, field accuracy 94.1% / 91.8% → 91.3%.
 *
 * - Promotions match by normalised name; when each pass returns exactly one, by position.
 * - Components match within a promotion by row, the pairs that agree most first (as the scorer pairs
 *   them), so list order does not decide.
 * - A field or logic answer is kept when both passes give it; the value and evidence come from the
 *   first pass. With `fields: 'first'` every field and answer of the first pass is kept, and only
 *   which promotions and components exist is decided by both passes. A promotion or component
 *   without a partner is dropped whole.
 * - A promotion both passes name but with no component pair (they read every part as a different
 *   kind of offer) is kept as the first pass read it and listed in `unsure`: the passes saw the
 *   promotion and disagree on what it is (manual run 1, 2026-12-01). Until S03b live run 1
 *   (2026-12-03) it was dropped, which lost two whole offers; the owner chose to keep it.
 * - raw_text, name and verticals come from the first pass.
 */
import type { Component, LogicAnswers, ParsedPromotion } from '@betpromo/domain';
import { LOGIC_QUESTION_NAMES, parsePromotion, rowOf } from '@betpromo/domain';
import { isDeepStrictEqual } from 'node:util';

/** Keys that are structure, not scored values. */
const STRUCTURE = new Set(['name', 'raw_text', 'components', 'verticals', 'logic']);

const normaliseName = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

type Loose = Record<string, unknown>;

function agreement(a: Component, b: Component): number {
  const left = a as unknown as Loose;
  const right = b as unknown as Loose;
  const fields = Object.keys(left).filter(
    (k) => !STRUCTURE.has(k) && k in right && isDeepStrictEqual(left[k], right[k]),
  ).length;
  const answers = LOGIC_QUESTION_NAMES.filter((q) => {
    const want = a.logic[q];
    return want !== undefined && b.logic[q]?.value === want.value;
  }).length;
  return fields + answers;
}

/** Index in `a` → index in `b`, same row only, most agreeing pairs first, ties in page order. */
function pairComponents(a: readonly Component[], b: readonly Component[]): Map<number, number> {
  const candidates: { i: number; j: number; score: number }[] = [];
  a.forEach((ca, i) => {
    const row = rowOf(ca.logic);
    b.forEach((cb, j) => {
      if (rowOf(cb.logic) === row) candidates.push({ i, j, score: agreement(ca, cb) });
    });
  });
  candidates.sort((x, y) => y.score - x.score || x.i - y.i || x.j - y.j);
  const partner = new Map<number, number>();
  const taken = new Set<number>();
  for (const { i, j } of candidates) {
    if (partner.has(i) || taken.has(j)) continue;
    partner.set(i, j);
    taken.add(j);
  }
  return partner;
}

/** Which fields a kept promotion or component takes: those both passes give, or all of the first. */
export type ConsensusFields = 'both' | 'first';

/** The fields of `a` that `b` also has; the names of the others are pushed to `dropped`. */
function sharedFields(
  a: Loose,
  b: Loose,
  path: string,
  dropped: string[],
  fields: ConsensusFields,
): Loose {
  const kept: Loose = {};
  for (const [k, v] of Object.entries(a)) {
    if (fields === 'first' || STRUCTURE.has(k) || k in b) kept[k] = v;
    else dropped.push(`${path}${k}`);
  }
  return kept;
}

function sharedComponent(
  a: Component,
  b: Component,
  path: string,
  dropped: string[],
  fields: ConsensusFields,
): Loose {
  const kept = sharedFields(a as unknown as Loose, b as unknown as Loose, path, dropped, fields);
  const logic: Loose = {};
  for (const q of LOGIC_QUESTION_NAMES) {
    const answer = a.logic[q];
    if (answer === undefined) continue;
    if (fields === 'first' || b.logic[q] !== undefined) logic[q] = answer;
    else dropped.push(`${path}logic.${q}`);
  }
  kept['logic'] = logic as LogicAnswers;
  return kept;
}

/** Drops labels used by one component and renames the rest A, B, … in order of first use. */
function canonicalChoiceGroups(components: Loose[]): void {
  const counts = new Map<unknown, number>();
  for (const c of components) {
    if (c['choice_group'] !== undefined)
      counts.set(c['choice_group'], (counts.get(c['choice_group']) ?? 0) + 1);
  }
  const names = new Map<unknown, string>();
  for (const c of components) {
    const label = c['choice_group'];
    if (label === undefined) continue;
    if ((counts.get(label) ?? 0) < 2) {
      delete c['choice_group'];
      continue;
    }
    if (!names.has(label)) names.set(label, String.fromCharCode(65 + names.size));
    c['choice_group'] = names.get(label);
  }
}

/** What both passes state of one promotion; undefined when no component pairs. */
function sharedPromotion(
  a: ParsedPromotion,
  b: ParsedPromotion,
  dropped: string[],
  fields: ConsensusFields,
): ParsedPromotion | undefined {
  const prefix = `${a.name}/`;
  const kept = sharedFields(a as unknown as Loose, b as unknown as Loose, prefix, dropped, fields);
  const partner = pairComponents(a.components, b.components);
  const components: Loose[] = [];
  a.components.forEach((c, i) => {
    const j = partner.get(i);
    const other = j === undefined ? undefined : b.components[j];
    if (other === undefined) dropped.push(`${prefix}components[${i}]`);
    else components.push(sharedComponent(c, other, `${prefix}components[${i}].`, dropped, fields));
  });
  if (components.length === 0) return undefined;
  canonicalChoiceGroups(components);
  kept['components'] = components;
  // verticals are derived from the components again.
  delete kept['verticals'];
  return parsePromotion(kept);
}

/**
 * What both passes state. `dropped` lists, in page order of the first pass, every promotion,
 * component, field and logic answer removed because only the first pass gave it. `unsure` names
 * the promotions both passes saw but read as different offers (no component pair); they are kept
 * as the first pass read them.
 */
export function consensus(
  first: readonly ParsedPromotion[],
  second: readonly ParsedPromotion[],
  opts: { readonly fields?: ConsensusFields } = {},
): { promotions: ParsedPromotion[]; dropped: string[]; unsure: string[] } {
  const fields = opts.fields ?? 'both';
  const dropped: string[] = [];
  const unsure: string[] = [];
  const unused = second.map((p) => ({ p, key: normaliseName(p.name) }));
  const promotions: ParsedPromotion[] = [];
  for (const a of first) {
    let at = unused.findIndex((u) => u.key === normaliseName(a.name));
    if (at === -1 && first.length === 1 && second.length === 1) at = 0;
    const match = at === -1 ? undefined : unused.splice(at, 1)[0];
    if (match === undefined) {
      dropped.push(a.name);
      continue;
    }
    // A promotion with no component pair is kept as the first pass read it; the component-level
    // entries its consensus attempt pushed are removed again.
    const mark = dropped.length;
    const shared = sharedPromotion(a, match.p, dropped, fields);
    if (shared === undefined) {
      dropped.splice(mark);
      unsure.push(a.name);
      promotions.push(a);
    } else promotions.push(shared);
  }
  return { promotions, dropped, unsure };
}
