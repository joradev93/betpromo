/**
 * The validation gate (S03): nothing invalid leaves the parser. Every promotion the model returns
 * must pass, in order: the domain schema, the active subset (CLAUDE.md rule 8), and the raw_text
 * check — each raw_text line must appear in the page text the model was given (rule 3).
 */
import type { ComponentType, ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { ZodError, z } from 'zod';
import { inPageOrder, untraceableLines } from './reduce.ts';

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
    const { fields, ...head } = c;
    return { ...decodeObject(fields, `components[${i}].fields`), ...head };
  });
  return { ...promotionFields, ...rest, components: decoded };
}

/**
 * The model's answer in domain shape: the JSON-text envelope decoded (type, vertical, name and
 * raw_text always from the envelope), text trimmed, unstated values removed, contribution pairs
 * mapped. Throws DecodeError when a fields text is not a JSON object.
 */
export function toDomainInput(item: unknown): unknown {
  return clean(isRecord(item) ? decodeEnvelope(item) : item);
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

export function gate(
  items: readonly unknown[],
  ctx: { readonly types: ReadonlySet<ComponentType>; readonly text: string },
): GateResult {
  const accepted: ParsedPromotion[] = [];
  const rejected: Rejected[] = [];

  items.forEach((item, index) => {
    const reject = (reasons: string[]): void => {
      rejected.push({ index, name: nameOf(item), reasons });
    };
    if (!isRecord(item)) return reject(['not a promotion object']);

    let promotion: ParsedPromotion;
    try {
      promotion = parsePromotion(toDomainInput(item));
    } catch (error) {
      if (error instanceof DecodeError) return reject([error.message]);
      if (!(error instanceof ZodError)) throw error;
      return reject([z.prettifyError(error).replace(/\n/g, ' ')]);
    }

    const reasons: string[] = [];
    for (const c of promotion.components) {
      if (!ctx.types.has(c.type))
        reasons.push(`component type ${c.type} is not in the active subset`);
    }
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
export function salvage(
  items: readonly unknown[],
  ctx: { readonly types: ReadonlySet<ComponentType>; readonly text: string },
): SalvageResult {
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

    if (Array.isArray(input['components'])) {
      const components = input['components'] as unknown[];
      const kept = components.filter(
        (c) => !isRecord(c) || ctx.types.has(c['type'] as ComponentType),
      );
      for (const c of components) {
        if (isRecord(c) && !kept.includes(c)) {
          removed.push(
            `${name}: component of type ${String(c['type'])} (not in the active subset)`,
          );
        }
      }
      input['components'] = kept;
    }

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
      const paths: Path[] = keys === undefined ? [issue.path] : keys.map((k) => [...issue.path, k]);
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
