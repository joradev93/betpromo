/**
 * Scores parser output against a fixture's expected.json (S01 plan, D6).
 *
 * - Promotions match by normalised name (lowercase, collapsed whitespace); first unused match wins.
 *   Exception (owner decision D11, 2026-11-14): when the page has exactly one expected promotion
 *   and the parser returns exactly one, they match by position, and the name is scored as one
 *   ordinary field — an item page's name is often ambiguous (banner, block headline, title).
 * - Components match by position inside a matched promotion.
 * - A "field" is one key of a promotion or component, except name, raw_text, type and verticals.
 *   Lists of text compare as sets; everything else compares deeply.
 * - "Invented" is a field present in the parser output that expected.json does not contain:
 *   data the source did not state (CLAUDE.md rule 2).
 */
import { isDeepStrictEqual } from 'node:util';
import type { Component, ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { ZodError, z } from 'zod';

export const MISSING = '(missing)';
export const EXTRA = '(extra)';

/** Rows are expected types (or EXTRA); columns are actual types (or MISSING). */
export type Confusion = Map<string, Map<string, number>>;

export interface FixtureScore {
  fieldsExpected: number;
  fieldsCorrect: number;
  componentsExpected: number;
  typesCorrect: number;
  promotionsExpected: number;
  promotionsMatched: number;
  rawTextPresent: number;
  promotionsMissing: number;
  promotionsExtra: number;
  confusion: Confusion;
  invented: string[];
  /** Parser output that failed the domain schema, as "<fixture>/output[i] <name>: <reason>". */
  outputsInvalid: string[];
}

const NOT_SCORED = new Set(['name', 'raw_text', 'type', 'verticals', 'components']);

const normaliseName = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

function scoredFields(obj: object): [string, unknown][] {
  return Object.entries(obj).filter(([k]) => !NOT_SCORED.has(k));
}

function sameValue(expected: unknown, actual: unknown): boolean {
  const isTextList = (v: unknown): v is string[] =>
    Array.isArray(v) && v.every((x) => typeof x === 'string');
  if (isTextList(expected) && isTextList(actual)) {
    // Order does not matter; multiplicity does: ['A','A'] is not ['A','B'].
    return isDeepStrictEqual([...expected].sort(), [...actual].sort());
  }
  return isDeepStrictEqual(expected, actual);
}

function bump(confusion: Confusion, row: string, column: string): void {
  const cells = confusion.get(row) ?? new Map<string, number>();
  cells.set(column, (cells.get(column) ?? 0) + 1);
  confusion.set(row, cells);
}

export function emptyScore(): FixtureScore {
  return {
    fieldsExpected: 0,
    fieldsCorrect: 0,
    componentsExpected: 0,
    typesCorrect: 0,
    promotionsExpected: 0,
    promotionsMatched: 0,
    rawTextPresent: 0,
    promotionsMissing: 0,
    promotionsExtra: 0,
    confusion: new Map(),
    invented: [],
    outputsInvalid: [],
  };
}

/** Compares two objects field by field and records correct and invented fields. */
function compareFields(
  s: FixtureScore,
  expected: object | undefined,
  actual: object | undefined,
  path: string,
): void {
  const want = new Map(expected === undefined ? [] : scoredFields(expected));
  const got = new Map(actual === undefined ? [] : scoredFields(actual));
  s.fieldsExpected += want.size;
  for (const [field, value] of want) {
    if (got.has(field) && sameValue(value, got.get(field))) s.fieldsCorrect += 1;
  }
  for (const field of got.keys()) {
    if (!want.has(field)) s.invented.push(`${path}${field}`);
  }
}

function compareComponents(
  s: FixtureScore,
  expected: readonly Component[],
  actual: readonly Component[],
  prefix: string,
): void {
  const n = Math.max(expected.length, actual.length);
  for (let i = 0; i < n; i += 1) {
    const want = expected[i];
    const got = actual[i];
    if (want !== undefined) {
      s.componentsExpected += 1;
      if (got?.type === want.type) s.typesCorrect += 1;
      bump(s.confusion, want.type, got?.type ?? MISSING);
    } else if (got !== undefined) {
      bump(s.confusion, EXTRA, got.type);
    }
    compareFields(s, want, got, `${prefix}components[${i}].`);
  }
}

export function score(
  expected: readonly ParsedPromotion[],
  actual: readonly ParsedPromotion[],
  fixtureId: string,
): FixtureScore {
  const s = emptyScore();
  const [onlyExpected] = expected;
  const [onlyActual] = actual;
  if (expected.length === 1 && actual.length === 1 && onlyExpected && onlyActual) {
    s.promotionsExpected = 1;
    s.promotionsMatched = 1;
    if (onlyActual.raw_text.trim() !== '') s.rawTextPresent = 1;
    s.fieldsExpected += 1;
    if (normaliseName(onlyExpected.name) === normaliseName(onlyActual.name)) s.fieldsCorrect += 1;
    const prefix = `${fixtureId}/${onlyExpected.name}/`;
    compareFields(s, onlyExpected, onlyActual, prefix);
    compareComponents(s, onlyExpected.components, onlyActual.components, prefix);
    return s;
  }
  const unused = actual.map((p, index) => ({ p, index, key: normaliseName(p.name) }));

  for (const want of expected) {
    s.promotionsExpected += 1;
    const at = unused.findIndex((u) => u.key === normaliseName(want.name));
    const got = at === -1 ? undefined : unused.splice(at, 1)[0]?.p;

    if (got === undefined) s.promotionsMissing += 1;
    else {
      s.promotionsMatched += 1;
      if (got.raw_text.trim() !== '') s.rawTextPresent += 1;
    }

    const prefix = `${fixtureId}/${want.name}/`;
    compareFields(s, want, got, prefix);
    compareComponents(s, want.components, got?.components ?? [], prefix);
  }

  for (const { p } of unused) {
    s.promotionsExtra += 1;
    const prefix = `${fixtureId}/${p.name}/`;
    // Counts nothing as expected: every stated field of an extra promotion is invented.
    const extra = emptyScore();
    compareFields(extra, undefined, p, prefix);
    compareComponents(extra, [], p.components, prefix);
    s.invented.push(...extra.invented);
    for (const [row, cells] of extra.confusion) {
      for (const [column, count] of cells) {
        for (let k = 0; k < count; k += 1) bump(s.confusion, row, column);
      }
    }
  }

  return s;
}

export function combine(scores: readonly FixtureScore[]): FixtureScore {
  const total = emptyScore();
  for (const s of scores) {
    total.fieldsExpected += s.fieldsExpected;
    total.fieldsCorrect += s.fieldsCorrect;
    total.componentsExpected += s.componentsExpected;
    total.typesCorrect += s.typesCorrect;
    total.promotionsExpected += s.promotionsExpected;
    total.promotionsMatched += s.promotionsMatched;
    total.rawTextPresent += s.rawTextPresent;
    total.promotionsMissing += s.promotionsMissing;
    total.promotionsExtra += s.promotionsExtra;
    total.invented.push(...s.invented);
    total.outputsInvalid.push(...s.outputsInvalid);
    for (const [row, cells] of s.confusion) {
      for (const [column, count] of cells) {
        const target = total.confusion.get(row) ?? new Map<string, number>();
        target.set(column, (target.get(column) ?? 0) + count);
        total.confusion.set(row, target);
      }
    }
  }
  return total;
}

function describeOutput(item: unknown): string {
  if (
    typeof item === 'object' &&
    item !== null &&
    'name' in item &&
    typeof item.name === 'string'
  ) {
    return item.name;
  }
  return '(no name)';
}

/**
 * Scores raw parser output. The parser is model-driven at runtime, so its output is untrusted:
 * every promotion is validated against the domain schema first. Invalid ones are recorded in
 * outputsInvalid and left out of the comparison (so their expected counterparts count as
 * missing). A stated `verticals` list is ignored and re-derived from the components.
 */
export function scoreParserOutput(
  expected: readonly ParsedPromotion[],
  actual: unknown,
  fixtureId: string,
): FixtureScore {
  if (!Array.isArray(actual)) {
    const s = score(expected, [], fixtureId);
    s.outputsInvalid.push(`${fixtureId}/output: parser did not return a list`);
    return s;
  }

  const valid: ParsedPromotion[] = [];
  const invalid: string[] = [];
  actual.forEach((item: unknown, i) => {
    const input =
      typeof item === 'object' && item !== null && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).filter(([k]) => k !== 'verticals'))
        : item;
    try {
      valid.push(parsePromotion(input));
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      const reason = z.prettifyError(error).replace(/\n/g, ' ');
      invalid.push(`${fixtureId}/output[${i}] ${describeOutput(item)}: ${reason}`);
    }
  });

  const s = score(expected, valid, fixtureId);
  s.outputsInvalid.push(...invalid);
  return s;
}
