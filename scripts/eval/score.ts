/**
 * Scores parser output against a fixture's expected.json (logic classification, gate G10).
 *
 * - Promotions match by normalised name (lowercase, collapsed whitespace); first unused match wins.
 *   Exception (owner decision D11, 2026-11-14): when the page has exactly one expected promotion
 *   and the parser returns exactly one, they match by position, and the name is scored as one
 *   ordinary field.
 * - Components match by **row** inside a matched promotion (the row is computed from the logic
 *   answers). Components of the same row pair by content (owner decision, 2026-11-15): the pairs
 *   whose fields and answers agree most are taken first; ties keep page order. A component whose
 *   row has no partner is unmatched: its expected fields and answers count as missing, its stated
 *   ones as invented (design 5.6). Leftovers are paired by order only to fill the row confusion
 *   matrix.
 * - A "field" is one key of a promotion or component, except name, raw_text, components,
 *   verticals and logic. Lists of text compare as sets; a text field also counts as correct when
 *   it is copied verbatim from the expected promotion's raw_text (owner decision, 2026-11-15);
 *   a table field (a list of rows, such as levels) earns the share of its cells that match
 *   (owner decision, 2026-11-16);
 *   everything else compares deeply.
 * - Answers are scored per question: an expected answer is correct when the actual value is the
 *   same; an actual answer the ground truth leaves out is invented.
 * - Evidence traceability: every stated evidence phrase of the parser output must be in the page
 *   text the parser read.
 */
import { isDeepStrictEqual } from 'node:util';
import type {
  Component,
  FieldName,
  ParsedPromotion,
  LogicQuestion,
  RowId,
  Vertical,
} from '@betpromo/domain';
import { FIELD_KIND, LOGIC_QUESTION_NAMES, parsePromotion, rowOf } from '@betpromo/domain';
import { ZodError, z } from 'zod';
import { inScope } from './scope.ts';

export const MISSING = '(missing)';
export const EXTRA = '(extra)';

/** Rows are expected rows (or EXTRA); columns are actual rows (or MISSING). */
export type Confusion = Map<string, Map<string, number>>;

type PerQuestion = Record<LogicQuestion, number>;

export interface FixtureScore {
  fieldsExpected: number;
  fieldsCorrect: number;
  componentsExpected: number;
  rowsCorrect: number;
  /** Row accuracy split by the expected row (reported, not gated): a rule row ... */
  classifiedExpected: number;
  classifiedCorrect: number;
  /** ... or `unclassified` (the ground truth states too little). */
  unclassifiedExpected: number;
  unclassifiedCorrect: number;
  answersExpected: PerQuestion;
  answersCorrect: PerQuestion;
  evidenceTotal: number;
  evidenceTraced: number;
  promotionsExpected: number;
  promotionsMatched: number;
  rawTextPresent: number;
  promotionsMissing: number;
  promotionsExtra: number;
  confusion: Confusion;
  invented: string[];
  /** Parser output that failed the domain schema, as "<fixture>/output[i] <name>: <reason>". */
  outputsInvalid: string[];
  /** Expected components outside the measured verticals, one entry per component (scope.ts). */
  outOfScope: Vertical[];
  /** Parser components outside the measured verticals, left out before scoring. */
  outputOutOfScope: number;
}

const NOT_SCORED = new Set(['name', 'raw_text', 'components', 'verticals', 'logic']);

const normaliseName = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();
const normaliseText = (text: string): string => text.replace(/\s+/g, ' ').trim();

const perQuestion = (): PerQuestion =>
  Object.fromEntries(LOGIC_QUESTION_NAMES.map((q) => [q, 0])) as PerQuestion;

export function emptyScore(): FixtureScore {
  return {
    fieldsExpected: 0,
    fieldsCorrect: 0,
    componentsExpected: 0,
    rowsCorrect: 0,
    classifiedExpected: 0,
    classifiedCorrect: 0,
    unclassifiedExpected: 0,
    unclassifiedCorrect: 0,
    answersExpected: perQuestion(),
    answersCorrect: perQuestion(),
    evidenceTotal: 0,
    evidenceTraced: 0,
    promotionsExpected: 0,
    promotionsMatched: 0,
    rawTextPresent: 0,
    promotionsMissing: 0,
    promotionsExtra: 0,
    confusion: new Map(),
    invented: [],
    outputsInvalid: [],
    outOfScope: [],
    outputOutOfScope: 0,
  };
}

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

/**
 * A text field (kind `text`) is correct when it equals the expected value or when it is copied
 * verbatim from the expected promotion's raw_text (owner decision, 2026-11-15): two faithful
 * quotes of the same clause should not differ only because each picked other words of it.
 */
function sameFieldValue(
  field: string,
  expected: unknown,
  actual: unknown,
  source: string,
): boolean {
  if (sameValue(expected, actual)) return true;
  if (FIELD_KIND[field as FieldName] !== 'text' || typeof actual !== 'string') return false;
  const quote = normaliseText(actual);
  return quote !== '' && normaliseText(source).includes(quote);
}

const isTable = (v: unknown): v is Record<string, unknown>[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((row) => typeof row === 'object' && row !== null && !Array.isArray(row));

const isRow = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The credit one field earns, 0..1. A table (levels, boost_ladder, deposits_covered: a list of
 * rows) earns credit cell by cell (owner decision, 2026-11-16): each expected row is found in the
 * answer by its `condition` (levels), or else by its position, and earns the share of its cells
 * with the same value; the table earns the average over its expected rows. A table that leaves out
 * one column, or has one row wrong, is nearly right, not wrong. Every other field earns 1 or 0.
 */
function fieldCredit(field: string, expected: unknown, actual: unknown, source: string): number {
  if (sameFieldValue(field, expected, actual, source)) return 1;
  if (!isTable(expected) || !Array.isArray(actual)) return 0;
  const rows = actual.filter(isRow);
  let credit = 0;
  expected.forEach((row, i) => {
    const key = row['condition'];
    const other = key === undefined ? rows[i] : rows.find((r) => r['condition'] === key);
    if (other === undefined) return;
    const cells = Object.keys(row);
    credit += cells.filter((c) => isDeepStrictEqual(row[c], other[c])).length / cells.length;
  });
  return credit / expected.length;
}

/** Compares two objects field by field and records correct and invented fields. */
function compareFields(
  s: FixtureScore,
  expected: object | undefined,
  actual: object | undefined,
  path: string,
  source: string,
): void {
  const want = new Map(expected === undefined ? [] : scoredFields(expected));
  const got = new Map(actual === undefined ? [] : scoredFields(actual));
  s.fieldsExpected += want.size;
  for (const [field, value] of want) {
    if (got.has(field)) s.fieldsCorrect += fieldCredit(field, value, got.get(field), source);
  }
  for (const field of got.keys()) {
    if (!want.has(field)) s.invented.push(`${path}${field}`);
  }
}

/** Compares the logic answers of two components question by question. */
function compareAnswers(
  s: FixtureScore,
  expected: Component | undefined,
  actual: Component | undefined,
  path: string,
): void {
  for (const q of LOGIC_QUESTION_NAMES) {
    const want = expected?.logic[q];
    const got = actual?.logic[q];
    if (want !== undefined) {
      s.answersExpected[q] += 1;
      if (got?.value === want.value) s.answersCorrect[q] += 1;
    } else if (got !== undefined) {
      s.invented.push(`${path}logic.${q}`);
    }
  }
}

function compareComponent(
  s: FixtureScore,
  expected: Component | undefined,
  actual: Component | undefined,
  path: string,
  source: string,
): void {
  compareFields(s, expected, actual, path, source);
  compareAnswers(s, expected, actual, path);
}

interface Indexed {
  readonly c: Component;
  readonly index: number;
  readonly row: RowId;
}

/** How much two components agree: the scored fields and logic answers with the same value. */
function agreement(expected: Component, actual: Component): number {
  const got = new Map(scoredFields(actual));
  const fields = scoredFields(expected).filter(
    ([field, value]) => got.has(field) && sameValue(value, got.get(field)),
  ).length;
  const answers = LOGIC_QUESTION_NAMES.filter((q) => {
    const want = expected.logic[q];
    return want !== undefined && actual.logic[q]?.value === want.value;
  }).length;
  return fields + answers;
}

/**
 * Pairs expected with actual components of the same row (owner decision, 2026-11-15): the pairs
 * that agree most are taken first, over the whole promotion, so the order in which the parser
 * lists same-row components does not decide which ones are compared. Ties keep page order.
 */
function pairByRow(want: readonly Indexed[], pool: readonly Indexed[]): Map<number, Indexed> {
  const candidates = want.flatMap((w) =>
    pool.filter((u) => u.row === w.row).map((u) => ({ w, u, score: agreement(w.c, u.c) })),
  );
  candidates.sort((a, b) => b.score - a.score || a.w.index - b.w.index || a.u.index - b.u.index);
  const partner = new Map<number, Indexed>();
  const taken = new Set<number>();
  for (const { w, u } of candidates) {
    if (partner.has(w.index) || taken.has(u.index)) continue;
    partner.set(w.index, u);
    taken.add(u.index);
  }
  return partner;
}

function compareComponents(
  s: FixtureScore,
  expected: readonly Component[],
  actual: readonly Component[],
  prefix: string,
  source: string,
): void {
  const index = (list: readonly Component[]): Indexed[] =>
    list.map((c, i) => ({ c, index: i, row: rowOf(c.logic) }));
  const want = index(expected);
  const pool = index(actual);
  const partner = pairByRow(want, pool);
  const paired = new Set([...partner.values()].map((u) => u.index));
  const unused = pool.filter((u) => !paired.has(u.index));
  const leftWant: Indexed[] = [];

  for (const w of want) {
    s.componentsExpected += 1;
    const unclassified = w.row === 'unclassified';
    if (unclassified) s.unclassifiedExpected += 1;
    else s.classifiedExpected += 1;
    const got = partner.get(w.index);
    if (got === undefined) {
      leftWant.push(w);
      continue;
    }
    s.rowsCorrect += 1;
    if (unclassified) s.unclassifiedCorrect += 1;
    else s.classifiedCorrect += 1;
    bump(s.confusion, w.row, got.row);
    compareComponent(s, w.c, got.c, `${prefix}components[${got.index}].`, source);
  }

  // Unmatched on both sides: nothing is credited; leftovers pair by order for the matrix only.
  leftWant.forEach((w, i) => {
    bump(s.confusion, w.row, unused[i]?.row ?? MISSING);
    compareComponent(s, w.c, undefined, `${prefix}components[${w.index}].`, source);
  });
  unused.forEach((u, i) => {
    if (i >= leftWant.length) bump(s.confusion, EXTRA, u.row);
    compareComponent(s, undefined, u.c, `${prefix}components[${u.index}].`, source);
  });
}

function countEvidence(
  s: FixtureScore,
  promotions: readonly ParsedPromotion[],
  page: string,
): void {
  const text = normaliseText(page);
  for (const p of promotions) {
    for (const c of p.components) {
      for (const q of LOGIC_QUESTION_NAMES) {
        const answer = c.logic[q];
        if (answer === undefined) continue;
        s.evidenceTotal += 1;
        if (text.includes(normaliseText(answer.evidence))) s.evidenceTraced += 1;
      }
    }
  }
}

export function score(
  expected: readonly ParsedPromotion[],
  actual: readonly ParsedPromotion[],
  fixtureId: string,
  pageText: string,
): FixtureScore {
  const s = emptyScore();
  countEvidence(s, actual, pageText);
  const [onlyExpected] = expected;
  const [onlyActual] = actual;
  if (expected.length === 1 && actual.length === 1 && onlyExpected && onlyActual) {
    s.promotionsExpected = 1;
    s.promotionsMatched = 1;
    if (onlyActual.raw_text.trim() !== '') s.rawTextPresent = 1;
    s.fieldsExpected += 1;
    if (normaliseName(onlyExpected.name) === normaliseName(onlyActual.name)) s.fieldsCorrect += 1;
    const prefix = `${fixtureId}/${onlyExpected.name}/`;
    compareFields(s, onlyExpected, onlyActual, prefix, onlyExpected.raw_text);
    compareComponents(
      s,
      onlyExpected.components,
      onlyActual.components,
      prefix,
      onlyExpected.raw_text,
    );
    return s;
  }
  const unused = actual.map((p) => ({ p, key: normaliseName(p.name) }));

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
    compareFields(s, want, got, prefix, want.raw_text);
    compareComponents(s, want.components, got?.components ?? [], prefix, want.raw_text);
  }

  for (const { p } of unused) {
    s.promotionsExtra += 1;
    const prefix = `${fixtureId}/${p.name}/`;
    compareFields(s, undefined, p, prefix, '');
    compareComponents(s, [], p.components, prefix, '');
  }

  return s;
}

/** A list page or list endpoint: did the parser find every promotion it lists? (reported only) */
export interface ListScore {
  expected: number;
  found: number;
  extra: number;
  /** Expected names not returned, as "<fixture>/<name>". */
  missing: string[];
  /** Returned names that are not expected, as "<fixture>/<name>". */
  extraNames: string[];
  /** Returned entries that are not a named promotion. */
  invalid: string[];
}

/**
 * Scores a list fixture by name only (list-pages design, 2026-11-15): names match like promotion
 * names (case and spaces ignored), and each expected card is matched at most once, so repeated
 * cards count.
 */
export function scoreList(
  expected: readonly { readonly name: string }[],
  actual: unknown,
  fixtureId: string,
): ListScore {
  const s: ListScore = {
    expected: expected.length,
    found: 0,
    extra: 0,
    missing: [],
    extraNames: [],
    invalid: [],
  };
  const got: string[] = [];
  (Array.isArray(actual) ? actual : [actual]).forEach((item: unknown, i) => {
    const name =
      typeof item === 'object' && item !== null && 'name' in item && typeof item.name === 'string'
        ? item.name
        : undefined;
    if (name === undefined || name.trim() === '') s.invalid.push(`${fixtureId}/output[${i}]`);
    else got.push(name);
  });
  const unused = got.map((name) => ({ name, key: normaliseName(name) }));
  for (const want of expected) {
    const at = unused.findIndex((u) => u.key === normaliseName(want.name));
    if (at === -1) s.missing.push(`${fixtureId}/${want.name}`);
    else {
      unused.splice(at, 1);
      s.found += 1;
    }
  }
  s.extra = unused.length;
  s.extraNames = unused.map((u) => `${fixtureId}/${u.name}`);
  return s;
}

export function combineLists(scores: readonly ListScore[]): ListScore {
  const total: ListScore = {
    expected: 0,
    found: 0,
    extra: 0,
    missing: [],
    extraNames: [],
    invalid: [],
  };
  for (const s of scores) {
    total.expected += s.expected;
    total.found += s.found;
    total.extra += s.extra;
    total.missing.push(...s.missing);
    total.extraNames.push(...s.extraNames);
    total.invalid.push(...s.invalid);
  }
  return total;
}

export function combine(scores: readonly FixtureScore[]): FixtureScore {
  const total = emptyScore();
  for (const s of scores) {
    total.fieldsExpected += s.fieldsExpected;
    total.fieldsCorrect += s.fieldsCorrect;
    total.componentsExpected += s.componentsExpected;
    total.rowsCorrect += s.rowsCorrect;
    total.classifiedExpected += s.classifiedExpected;
    total.classifiedCorrect += s.classifiedCorrect;
    total.unclassifiedExpected += s.unclassifiedExpected;
    total.unclassifiedCorrect += s.unclassifiedCorrect;
    total.evidenceTotal += s.evidenceTotal;
    total.evidenceTraced += s.evidenceTraced;
    total.promotionsExpected += s.promotionsExpected;
    total.promotionsMatched += s.promotionsMatched;
    total.rawTextPresent += s.rawTextPresent;
    total.promotionsMissing += s.promotionsMissing;
    total.promotionsExtra += s.promotionsExtra;
    total.invented.push(...s.invented);
    total.outputsInvalid.push(...s.outputsInvalid);
    total.outOfScope.push(...s.outOfScope);
    total.outputOutOfScope += s.outputOutOfScope;
    for (const q of LOGIC_QUESTION_NAMES) {
      total.answersExpected[q] += s.answersExpected[q];
      total.answersCorrect[q] += s.answersCorrect[q];
    }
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
 *
 * With `verticals` (the MVP scope, owner decision 2026-11-27), only components in those verticals
 * are scored, on both sides; what is left out is counted in outOfScope and outputOutOfScope.
 * Component indices in reported paths then count the in-scope components only, like the gate's
 * output. Without it, every vertical is scored.
 */
export function scoreParserOutput(
  expectedAll: readonly ParsedPromotion[],
  actual: unknown,
  fixtureId: string,
  pageText: string,
  verticals?: ReadonlySet<Vertical>,
): FixtureScore {
  const scoped = verticals === undefined ? undefined : inScope(expectedAll, verticals);
  const expected = scoped?.kept ?? expectedAll;
  if (!Array.isArray(actual)) {
    const s = score(expected, [], fixtureId, pageText);
    s.outputsInvalid.push(`${fixtureId}/output: parser did not return a list`);
    s.outOfScope.push(...(scoped?.out ?? []));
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

  const output = verticals === undefined ? { kept: valid, out: [] } : inScope(valid, verticals);
  const s = score(expected, output.kept, fixtureId, pageText);
  s.outputsInvalid.push(...invalid);
  s.outOfScope.push(...(scoped?.out ?? []));
  s.outputOutOfScope = output.out.length;
  return s;
}
