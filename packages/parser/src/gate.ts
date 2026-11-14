/**
 * The validation gate (S03): nothing invalid leaves the parser. Components outside the operator's
 * active verticals are dropped first (CLAUDE.md rule 8, decision 18); every promotion must then
 * pass the domain schema (logic answers with evidence in the promotion's raw_text, gate G10) and
 * the raw_text check — each raw_text line must appear in the page text the model was given
 * (rule 3).
 */
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import { LOGIC_QUESTION_NAMES, parsePromotion } from '@betpromo/domain';
import { ZodError, z } from 'zod';
import { NOT_STATED } from './output-schema.ts';
import { inPageOrder, untraceableLines } from './reduce.ts';

export interface GateContext {
  readonly verticals: ReadonlySet<Vertical>;
  readonly text: string;
}

export interface Rejected {
  readonly index: number;
  readonly name: string;
  readonly reasons: readonly string[];
}

export interface GateResult {
  readonly accepted: ParsedPromotion[];
  readonly rejected: Rejected[];
}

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

/** The JSON-text envelope (output-schema.ts) back to flat domain fields; flat input passes through. */
function decodeEnvelope(item: Record<string, unknown>): Record<string, unknown> {
  if (!('promotion_fields' in item)) return item;
  const { promotion_fields: pf, components, ...rest } = item;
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
  return { ...promotionFields, ...rest, components: decoded };
}

/**
 * The model's answer in domain shape: the JSON-text envelope decoded (type, vertical, name and
 * raw_text always from the envelope), text trimmed, unstated values removed, contribution pairs
 * mapped. Throws DecodeError when a fields text is not a JSON object.
 */
export function toDomainInput(item: unknown): unknown {
  const out = clean(isRecord(item) ? decodeEnvelope(item) : item);
  // A component with no stated answer keeps an empty logic object (clean removes empty objects).
  if (isRecord(out) && Array.isArray(out['components'])) {
    for (const c of out['components']) if (isRecord(c) && !('logic' in c)) c['logic'] = {};
  }
  return out;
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
 * The promotion with raw_text in page order, or the raw_text lines that are not on the page.
 * Lines that are all on the page but out of order are sorted, never reworded.
 */
function traceable(promotion: ParsedPromotion, text: string): ParsedPromotion | string[] {
  const missing = untraceableLines(promotion.raw_text, text);
  if (missing.length === 0) return promotion;
  const ordered = inPageOrder(promotion.raw_text, text);
  return ordered === undefined ? missing : { ...promotion, raw_text: ordered };
}

const nameOf = (item: unknown): string =>
  isRecord(item) && typeof item['name'] === 'string' && item['name'].trim() !== ''
    ? item['name']
    : '(no name)';

export function gate(items: readonly unknown[], ctx: GateContext): GateResult {
  const accepted: ParsedPromotion[] = [];
  const rejected: Rejected[] = [];

  items.forEach((item, index) => {
    const reject = (reasons: string[]): void => {
      rejected.push({ index, name: nameOf(item), reasons });
    };
    if (!isRecord(item)) return reject(['not a promotion object']);

    let promotion: ParsedPromotion;
    try {
      const input = inScope(toDomainInput(item), ctx.verticals);
      if (input === undefined) return undefined;
      promotion = parsePromotion(input);
    } catch (error) {
      if (error instanceof DecodeError) return reject([error.message]);
      if (!(error instanceof ZodError)) throw error;
      return reject([z.prettifyError(error).replace(/\n/g, ' ')]);
    }

    const reasons: string[] = [];
    const traced = traceable(promotion, ctx.text);
    if (Array.isArray(traced)) {
      reasons.push(
        `raw_text lines not found on the page: ${traced.map((l) => `"${l}"`).join(', ')}`,
      );
    }
    if (reasons.length > 0 || Array.isArray(traced)) return reject(reasons);
    accepted.push(traced);
    return undefined;
  });

  return { accepted, rejected };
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
 * components of a type outside the active subset), then validate again. Removing never invents
 * a value (CLAUDE.md rule 2), and every removal is reported. A promotion whose raw_text is not on
 * the page is never salvaged.
 */
export function salvage(items: readonly unknown[], ctx: GateContext): SalvageResult {
  const accepted: ParsedPromotion[] = [];
  const rejected: Rejected[] = [];
  const removed: string[] = [];

  items.forEach((item, index) => {
    const name = nameOf(item);
    const reject = (reasons: string[]): void => {
      rejected.push({ index, name, reasons });
    };
    if (!isRecord(item)) return reject(['not a promotion object']);

    let input: Record<string, unknown>;
    try {
      input = structuredClone(toDomainInput(item)) as Record<string, unknown>;
    } catch (error) {
      if (error instanceof DecodeError) return reject([error.message]);
      throw error;
    }

    const scoped = inScope(input, ctx.verticals, (vertical) =>
      removed.push(`${name}: component in vertical ${vertical} (not an active vertical)`),
    );
    if (scoped === undefined) return undefined;
    input = scoped as Record<string, unknown>;

    for (let attempt = 0; attempt < 25; attempt += 1) {
      const result = parsedPromotionGuard(input);
      if (result.ok) {
        const traced = traceable(result.promotion, ctx.text);
        if (Array.isArray(traced)) {
          return reject([
            `raw_text lines not found on the page: ${traced.map((l) => `"${l}"`).join(', ')}`,
          ]);
        }
        accepted.push(traced);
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

  return { accepted, rejected, removed };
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
