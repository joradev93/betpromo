/**
 * The validation gate (S03): nothing invalid leaves the parser. Components outside the operator's
 * active verticals are dropped first (CLAUDE.md rule 8, decision 18); every promotion must then
 * pass the domain schema (logic answers with evidence in the promotion's raw_text, gate G10) and
 * the raw_text check — each raw_text line must appear in the page text the model was given
 * (rule 3). The model gives raw_text as line ranges of the numbered page (raw_lines); the gate
 * builds raw_text from those lines (design 2026-11-15), so it is verbatim by construction.
 */
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import { LOGIC_QUESTION_NAMES, parsePromotion } from '@betpromo/domain';
import { ZodError, z } from 'zod';
import { NEVER_WRITTEN_FIELDS } from './instructions.ts';
import { NOT_STATED } from './output-schema.ts';
import { pageLines, plainText, textOfRanges } from './lines.ts';
import { inPageOrder, untraceableLines } from './reduce.ts';

export interface GateContext {
  readonly verticals: ReadonlySet<Vertical>;
  /** The page text the model was given: numbered lines in item mode (lines.ts). */
  readonly text: string;
}

export interface Rejected {
  readonly index: number;
  readonly name: string;
  readonly reasons: readonly string[];
}

export interface GateResultOf<T> {
  /** Out-of-scope promotions left out, when the gate counts them (the item gate does). */
  readonly outOfScope?: number;
  readonly accepted: T[];
  readonly rejected: Rejected[];
  /** Never-written fields removed from the accepted promotions, as "<name>/<path>" (dropNeverWritten). */
  readonly notWritten?: readonly string[];
}

export type GateResult = GateResultOf<ParsedPromotion> & {
  /** Promotions silently left out because no component is in an active vertical (rule 8). */
  readonly outOfScope: number;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isEmpty = (v: unknown): boolean =>
  v === null ||
  v === undefined ||
  v === '' ||
  (Array.isArray(v) && v.length === 0) ||
  (isRecord(v) && Object.keys(v).length === 0);

/** {name, percent} pairs, as the output schema asks for them, back to the domain's map. */
function contributionMap(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const pairs = value.filter(isRecord);
  if (pairs.length !== value.length) return value;
  return Object.fromEntries(pairs.map((p) => [p['name'], p['percent']]));
}

function clean(value: unknown): unknown {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map(clean).filter((v) => !isEmpty(v));
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value)) {
    const v = clean(key === 'game_contribution' ? contributionMap(raw) : raw);
    if (!isEmpty(v)) out[key] = v;
  }
  return out;
}

class DecodeError extends Error {}

function decodeObject(text: unknown, where: string): Record<string, unknown> {
  if (typeof text !== 'string') throw new DecodeError(`${where} is not text`);
  let value: unknown;
  try {
    value = JSON.parse(text.trim() === '' ? '{}' : text);
  } catch {
    throw new DecodeError(`${where} is not a JSON object: ${text.slice(0, 80)}`);
  }
  if (!isRecord(value))
    throw new DecodeError(`${where} is not a JSON object: ${text.slice(0, 80)}`);
  return value;
}

/** The promotion-level fields promotion_fields may hold (parsedPromotionInputSchema). */
const PROMOTION_FIELDS = new Set([
  'terms_url',
  'min_deposit',
  'currency',
  'new_customers_only',
  'country_restrictions',
  'starts_on',
  'ends_on',
]);

/** raw_text from the envelope's raw_lines; throws DecodeError when the ranges are wrong. */
function rawTextOf(item: Record<string, unknown>, lines: ReadonlyMap<number, string>): string {
  if (!('raw_lines' in item)) {
    throw new DecodeError("raw_lines is missing: give the line ranges of the promotion's text");
  }
  const built = textOfRanges(item['raw_lines'], lines);
  if (!built.ok) throw new DecodeError(`raw_lines: ${built.reason}`);
  return built.text;
}

/** The JSON-text envelope (output-schema.ts) back to flat domain fields; flat input passes through. */
function decodeEnvelope(
  item: Record<string, unknown>,
  lines: ReadonlyMap<number, string>,
): Record<string, unknown> {
  if (!('promotion_fields' in item)) return item;
  const raw_text = rawTextOf(item, lines);
  const { promotion_fields: pf, components, ...rest } = item;
  // raw_text is only ever the text of the ranges, never a copy the answer carries.
  Reflect.deleteProperty(rest, 'raw_lines');
  Reflect.deleteProperty(rest, 'raw_text');
  const promotionFields = decodeObject(pf, 'promotion_fields');
  const misplaced = Object.keys(promotionFields).filter(
    (k) => !PROMOTION_FIELDS.has(k) && !['name', 'raw_text', 'components'].includes(k),
  );
  if (misplaced.length > 0) {
    throw new DecodeError(
      `promotion_fields holds component fields (${misplaced.join(', ')}); put them in a component's fields`,
    );
  }
  const decoded = (Array.isArray(components) ? components : []).map((c: unknown, i) => {
    if (!isRecord(c) || !('fields' in c)) return c;
    const { fields, vertical } = c;
    const logic: Record<string, unknown> = {};
    for (const q of LOGIC_QUESTION_NAMES) {
      const answer = c[q];
      if (isRecord(answer) && answer['value'] !== NOT_STATED) logic[q] = answer;
    }
    const values = decodeObject(fields, `components[${i}].fields`);
    // The envelope's vertical and answers always win over anything the fields text repeats.
    return { ...values, vertical, logic };
  });
  return { ...promotionFields, ...rest, raw_text, components: decoded };
}

/**
 * The model's answer in domain shape: the JSON-text envelope decoded (vertical and name from the
 * envelope, raw_text built from its raw_lines on the numbered page `lines`), text trimmed,
 * unstated values removed, contribution pairs mapped. Throws DecodeError when a fields text is not
 * a JSON object or the raw_lines are wrong.
 */
export function toDomainInput(
  item: unknown,
  lines: ReadonlyMap<number, string> = new Map(),
): unknown {
  const out = clean(isRecord(item) ? decodeEnvelope(item, lines) : item);
  // A component with no stated answer keeps an empty logic object (clean removes empty objects).
  if (isRecord(out) && Array.isArray(out['components'])) {
    for (const c of out['components']) if (isRecord(c) && !('logic' in c)) c['logic'] = {};
  }
  return out;
}

const NEVER_WRITTEN: ReadonlySet<string> = new Set(NEVER_WRITTEN_FIELDS);

/**
 * Removes the fields the parser never writes (owner decision 2026-11-16: mechanic, drop_mechanic,
 * points_system, earn_rate, rewards), on each component and inside its levels, and returns their
 * paths as "<promotion name>/components[i].field"; levels left with only a condition are removed as
 * well ("…/components[i].levels"). The instructions already say not to write
 * them; the count is reported in the scorecard, not gated (docs/05-execution-plan.md), so a model
 * that still writes them stays visible. The input is not changed.
 */
export function dropNeverWritten(input: unknown): { input: unknown; dropped: string[] } {
  const dropped: string[] = [];
  if (!isRecord(input) || !Array.isArray(input['components'])) return { input, dropped };
  const name = nameOf(input);
  const without = (fields: Record<string, unknown>, at: string): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(fields)) {
      if (NEVER_WRITTEN.has(key)) dropped.push(`${name}/${at}.${key}`);
      else out[key] = value;
    }
    return out;
  };
  const components = input['components'].map((c: unknown, i) => {
    if (!isRecord(c)) return c;
    const at = `components[${i}]`;
    const out = without(c, at);
    if (Array.isArray(out['levels'])) {
      const before = dropped.length;
      const levels = out['levels'].map((l: unknown, j) =>
        isRecord(l) ? without(l, `${at}.levels[${j}]`) : l,
      );
      // A level needs a value besides its condition. When the drop leaves every level with only
      // a condition, the levels say nothing and go too, rather than failing validation.
      const onlyConditions = levels.every(
        (l) => isRecord(l) && Object.keys(l).every((k) => k === 'condition'),
      );
      if (dropped.length > before && onlyConditions) {
        Reflect.deleteProperty(out, 'levels');
        dropped.push(`${name}/${at}.levels`);
      } else out['levels'] = levels;
    }
    return out;
  });
  return { input: { ...input, components }, dropped };
}

/**
 * Drops the components outside the active verticals. Returns undefined when the promotion had
 * components and none is in scope: it is not for this operator and is left out, not rejected.
 */
function inScope(
  input: unknown,
  verticals: ReadonlySet<Vertical>,
  dropped: (vertical: string) => void = () => undefined,
): unknown {
  if (!isRecord(input) || !Array.isArray(input['components'])) return input;
  const all = input['components'] as unknown[];
  const kept = all.filter((c) => !isRecord(c) || verticals.has(c['vertical'] as Vertical));
  for (const c of all) if (isRecord(c) && !kept.includes(c)) dropped(String(c['vertical']));
  if (all.length > 0 && kept.length === 0) return undefined;
  return { ...input, components: kept };
}

/**
 * The input with raw_text in page order. Lines that are all on the page but out of order are
 * sorted (never reworded) BEFORE validation, so evidence is checked against the text as the page
 * has it, not against the model's order.
 */
function inOrder(input: unknown, text: string): unknown {
  if (!isRecord(input) || typeof input['raw_text'] !== 'string') return input;
  const raw = input['raw_text'];
  if (untraceableLines(raw, text).length === 0) return input;
  const ordered = inPageOrder(raw, text);
  return ordered === undefined ? input : { ...input, raw_text: ordered };
}

/** The raw_text lines of a validated promotion that are not on the page. */
const notOnPage = (promotion: ParsedPromotion, text: string): string[] =>
  untraceableLines(promotion.raw_text, text);

/** A promotion must have a component; a card that states no logic is one with no answers. */
function noComponents(input: unknown): string | undefined {
  if (!isRecord(input)) return undefined;
  const components = input['components'];
  if (Array.isArray(components) && components.length > 0) return undefined;
  return (
    'components is empty: a promotion has at least one component — a card that states no ' +
    'logic is one component with every answer not_stated'
  );
}

const nameOf = (item: unknown): string =>
  isRecord(item) && typeof item['name'] === 'string' && item['name'].trim() !== ''
    ? item['name']
    : '(no name)';

/** Added to an evidence rejection when raw_text was built from the model's ranges. */
const RANGES_HINT =
  'raw_text is built from your raw_lines: the raw_lines must cover every evidence phrase, and ' +
  'evidence never includes the line numbers';

export type BuiltCheck =
  | {
      readonly ok: true;
      readonly promotion: ParsedPromotion;
      readonly droppedVerticals: readonly string[];
    }
  | { readonly ok: false; readonly outOfScope: true; readonly droppedVerticals: readonly string[] }
  | { readonly ok: false; readonly outOfScope?: never; readonly reasons: readonly string[] };

/**
 * The checks every promotion passes, in order: has components, in an active vertical, valid under
 * the domain schema, raw_text on the page (`plain`, no line numbers). `reorder` sorts raw_text
 * into page order first (model answers only). `error` is the schema error, for the gate's hint.
 */
function checkDecoded(
  decoded: unknown,
  verticals: ReadonlySet<Vertical>,
  plain: string,
  reorder: boolean,
): { check: BuiltCheck; error?: ZodError } {
  const empty = noComponents(decoded);
  if (empty !== undefined) return { check: { ok: false, reasons: [empty] } };
  const droppedVerticals: string[] = [];
  const input = inScope(decoded, verticals, (v) => droppedVerticals.push(v));
  if (input === undefined) return { check: { ok: false, outOfScope: true, droppedVerticals } };
  let promotion: ParsedPromotion;
  try {
    promotion = parsePromotion(reorder ? inOrder(input, plain) : input);
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    const reasons = [z.prettifyError(error).replace(/\n/g, ' ')];
    return { check: { ok: false, reasons }, error };
  }
  const missing = notOnPage(promotion, plain);
  if (missing.length > 0) {
    const reasons = [
      `raw_text lines not found on the page: ${missing.map((l) => `"${l}"`).join(', ')}`,
    ];
    return { check: { ok: false, reasons } };
  }
  return { check: { ok: true, promotion, droppedVerticals } };
}

/**
 * The gate's checks for a promotion that code built (the spreadsheet reader), not the model: no
 * decoding, no never-written removal, no reordering. `ctx.text` is plain text, without line numbers.
 */
export function checkBuilt(input: unknown, ctx: GateContext): BuiltCheck {
  return checkDecoded(input, ctx.verticals, plainText(ctx.text), false).check;
}

export function gate(items: readonly unknown[], ctx: GateContext): GateResult {
  const accepted: ParsedPromotion[] = [];
  const rejected: Rejected[] = [];
  const notWritten: string[] = [];
  let outOfScope = 0;
  const lines = pageLines(ctx.text);
  const plain = plainText(ctx.text);

  items.forEach((item, index) => {
    const reject = (reasons: readonly string[]): void => {
      rejected.push({ index, name: nameOf(item), reasons });
    };
    if (!isRecord(item)) return reject(['not a promotion object']);

    let written: ReturnType<typeof dropNeverWritten>;
    try {
      written = dropNeverWritten(toDomainInput(item, lines));
    } catch (error) {
      if (error instanceof DecodeError) return reject([error.message]);
      throw error;
    }
    const { check, error } = checkDecoded(written.input, ctx.verticals, plain, true);
    if (check.ok) {
      accepted.push(check.promotion);
      notWritten.push(...written.dropped);
    } else if (check.outOfScope === undefined) {
      const hint =
        error !== undefined &&
        'raw_lines' in item &&
        error.issues.some((i) => /evidence/i.test(i.message));
      reject(hint ? [...check.reasons, RANGES_HINT] : check.reasons);
    } else {
      outOfScope += 1;
    }
    return undefined;
  });

  return { accepted, rejected, notWritten, outOfScope };
}

export interface SalvageResult extends GateResult {
  /** What was removed to make promotions valid, as "<promotion>: <path>". */
  readonly removed: string[];
}

type Path = readonly PropertyKey[];

function deleteAt(root: unknown, path: Path): boolean {
  if (path.length === 0) return false;
  let node: unknown = root;
  for (const key of path.slice(0, -1)) {
    if (typeof node !== 'object' || node === null) return false;
    node = (node as Record<PropertyKey, unknown>)[key];
  }
  const last = path[path.length - 1];
  if (Array.isArray(node) && typeof last === 'number') {
    if (last >= node.length) return false;
    node.splice(last, 1);
    return true;
  }
  if (isRecord(node) && typeof last === 'string' && last in node) {
    Reflect.deleteProperty(node, last);
    return true;
  }
  return false;
}

/**
 * The last resort after a failed repair: remove only the values the domain rejects (and
 * components outside the active verticals), then validate again. Removing never invents
 * a value (CLAUDE.md rule 2), and every removal is reported. A promotion whose raw_text is not on
 * the page is never salvaged.
 */
export function salvage(items: readonly unknown[], ctx: GateContext): SalvageResult {
  const accepted: ParsedPromotion[] = [];
  const rejected: Rejected[] = [];
  const removed: string[] = [];
  const notWritten: string[] = [];
  let outOfScope = 0;
  const lines = pageLines(ctx.text);
  const plain = plainText(ctx.text);

  items.forEach((item, index) => {
    const name = nameOf(item);
    const reject = (reasons: string[]): void => {
      rejected.push({ index, name, reasons });
    };
    if (!isRecord(item)) return reject(['not a promotion object']);

    let input: Record<string, unknown>;
    let dropped: string[];
    try {
      const written = dropNeverWritten(toDomainInput(item, lines));
      dropped = written.dropped;
      input = structuredClone(inOrder(written.input, plain)) as Record<string, unknown>;
    } catch (error) {
      if (error instanceof DecodeError) return reject([error.message]);
      throw error;
    }
    const empty = noComponents(input);
    if (empty !== undefined) return reject([empty]);

    const scoped = inScope(input, ctx.verticals, (vertical) =>
      removed.push(`${name}: component in vertical ${vertical} (not an active vertical)`),
    );
    if (scoped === undefined) {
      outOfScope += 1;
      return undefined;
    }
    input = scoped as Record<string, unknown>;

    for (let attempt = 0; attempt < 25; attempt += 1) {
      const result = parsedPromotionGuard(input);
      if (result.ok) {
        const missing = notOnPage(result.promotion, plain);
        if (missing.length > 0) {
          return reject([
            `raw_text lines not found on the page: ${missing.map((l) => `"${l}"`).join(', ')}`,
          ]);
        }
        accepted.push(result.promotion);
        notWritten.push(...dropped);
        return undefined;
      }
      const issue = result.issues[0];
      if (issue === undefined) return reject(['invalid promotion']);
      const keys = issue.code === 'unrecognized_keys' ? issue.keys : undefined;
      const paths: Path[] = (
        keys === undefined ? [issue.path] : keys.map((k) => [...issue.path, k])
      ).map(answerPath);
      const progress = paths.map((p) => deleteAt(input, p)).some(Boolean);
      if (
        !progress ||
        paths.some(
          (p) => p.length <= 1 && ['name', 'raw_text', 'components'].includes(String(p[0])),
        )
      ) {
        return reject([z.prettifyError(new ZodError(result.issues)).replace(/\n/g, ' ')]);
      }
      for (const p of paths) removed.push(`${name}: ${p.map(String).join('.')}`);
    }
    return reject(['too many invalid values to salvage']);
  });

  return { accepted, rejected, removed, notWritten, outOfScope };
}

/** An issue inside a logic answer removes the whole answer: a value without evidence is invalid. */
function answerPath(path: Path): Path {
  const at = path.indexOf('logic');
  return at === -1 ? path : path.slice(0, at + 2);
}

function parsedPromotionGuard(
  input: unknown,
): { ok: true; promotion: ParsedPromotion } | { ok: false; issues: z.core.$ZodIssue[] } {
  try {
    return { ok: true, promotion: parsePromotion(input) };
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    return { ok: false, issues: error.issues };
  }
}
