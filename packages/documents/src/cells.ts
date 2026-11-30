// Cell readers (S11): turn the text of one spreadsheet cell into a field value.
// CLAUDE.md rule 2: when a cell is ambiguous or does not state the value, the answer is
// "not ok" and the field is left out. A reader never guesses. Every value is checked against
// the domain schema for its kind before it is returned.
import { fieldSchema } from '@betpromo/domain';

/** The field kinds a single cell can state. Maps, ranges and tiers need more than one cell. */
export const CELL_KINDS = [
  'money',
  'percent',
  'multiplier',
  'odds',
  'count',
  'boolean',
  'text',
  'text_list',
  'date',
  'url',
  'currency',
] as const;

export type CellKind = (typeof CELL_KINDS)[number];

export const isCellKind = (kind: string): kind is CellKind =>
  (CELL_KINDS as readonly string[]).includes(kind);

export type CellRead =
  | { readonly ok: true; readonly value: unknown; readonly currency?: string }
  | { readonly ok: false };

const NOT_OK: CellRead = { ok: false };

const SYMBOLS: Readonly<Record<string, string>> = { '£': 'GBP', '€': 'EUR' };
// Every ISO 4217 code the runtime knows. Arbitrary three-letter words ("Min", "fee") are not codes.
const CODES = new Set(Intl.supportedValuesOf('currency'));

/**
 * "35", "35.5", "35,5", "1,000", "1.000,50", "1,000.50", "1 000", "12 345,50". Undefined when
 * unreadable or ambiguous. A space is read only as a thousands separator: "3 5" is not a number.
 */
function parseNumber(raw: string): number | undefined {
  const s = raw.trim().replace(/\s/g, ' ');
  let normalised: string;
  if (/^\d+$/.test(s)) normalised = s;
  else if (/^\d+\.\d+$/.test(s)) {
    // "1.000" could be one or one thousand: the cell does not say, so it is not read.
    if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return undefined;
    normalised = s;
  } else if (/^\d+,\d{1,2}$/.test(s)) normalised = s.replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) normalised = s.replaceAll(',', '');
  else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s))
    normalised = s.replaceAll('.', '').replace(',', '.');
  // With spaces as the thousands separator, a "." or "," after them is the decimal mark, except
  // before exactly three digits: "1 000.000" may be another thousands group, so it is not read.
  else if (/^\d{1,3}( \d{3})+([.,]\d+)?$/.test(s)) {
    if (/[.,]\d{3}$/.test(s)) return undefined;
    normalised = s.replaceAll(' ', '').replace(',', '.');
  } else return undefined;
  const n = Number(normalised);
  return Number.isFinite(n) ? n : undefined;
}

function valid(kind: CellKind, value: unknown, currency?: string): CellRead {
  if (!fieldSchema(kind).safeParse(value).success) return NOT_OK;
  return currency === undefined ? { ok: true, value } : { ok: true, value, currency };
}

/**
 * The currency a token states: `£`, `€`, or an ISO code written in upper case. Case is part of
 * what the file states: "all" and "try" are words, not the codes ALL and TRY.
 */
export function currencyOf(token: string): string | undefined {
  const t = token.trim();
  const symbol = SYMBOLS[t];
  if (symbol !== undefined) return symbol;
  return /^[A-Z]{3}$/.test(t) && CODES.has(t) ? t : undefined;
}

function readMoney(text: string): CellRead {
  const m = /^(?:([£€$]|[A-Za-z]{3})\s*)?(\d[\d.,\s]*\d|\d)(?:\s*([£€$]|[A-Za-z]{3}))?$/.exec(text);
  if (m === null) return NOT_OK;
  const [, before, amount, after] = m;
  if (before !== undefined && after !== undefined) return NOT_OK;
  const sign = before ?? after;
  let currency: string | undefined;
  // "$" is ambiguous (US, Canadian, Australian ...): it states no currency.
  if (sign !== undefined && sign !== '$') {
    currency = currencyOf(sign);
    if (currency === undefined) return NOT_OK;
  }
  const n = parseNumber(amount ?? '');
  return n === undefined ? NOT_OK : valid('money', n, currency);
}

function readOdds(text: string): CellRead {
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(text);
  if (fraction !== null) {
    const denominator = Number(fraction[2]);
    return denominator === 0 ? NOT_OK : valid('odds', 1 + Number(fraction[1]) / denominator);
  }
  const n = parseNumber(text);
  return n === undefined ? NOT_OK : valid('odds', n);
}

/**
 * ISO dates, or day-first "24/12/2026" only when it cannot be read the other way: the day is
 * above 12, or day and month are equal. "03/04/2026" is 3 April or 4 March, so it is not read.
 */
function readDate(text: string): CellRead {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return valid('date', text);
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (dmy === null) return NOT_OK;
  const [, d = '', m = '', y = ''] = dmy;
  if (Number(d) <= 12 && Number(d) !== Number(m)) return NOT_OK;
  return valid('date', `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
}

/**
 * A count with an optional unit word, which must be one of `units` (case ignored): "7 days" under
 * an expiry in days, never "48 hours". With no units given, a unit word makes the cell unreadable.
 */
function readCount(text: string, units: readonly string[]): CellRead {
  const m = /^(\d[\d.,]*)(?:\s+(\S.*))?$/.exec(text);
  if (m === null) return NOT_OK;
  const unit = m[2]?.toLowerCase().replace(/\s+/g, ' ');
  if (unit !== undefined && !units.includes(unit)) return NOT_OK;
  const n = parseNumber(m[1] ?? '');
  return n === undefined ? NOT_OK : valid('count', n);
}

const TRUE = new Set(['yes', 'y', 'true', '1']);
const FALSE = new Set(['no', 'n', 'false', '0']);

/**
 * `units`: for `count` cells, the unit words the field's own unit allows (`countUnits` in
 * headers.ts). Ignored for other kinds.
 */
export function readCell(kind: CellKind, text: string, units: readonly string[] = []): CellRead {
  const s = text.trim();
  if (s === '') return NOT_OK;
  switch (kind) {
    case 'money':
      return readMoney(s);
    case 'percent': {
      const m = /^(\d[\d.,\s]*?)\s*%?$/.exec(s);
      const n = m === null ? undefined : parseNumber(m[1] ?? '');
      return n === undefined ? NOT_OK : valid('percent', n);
    }
    case 'multiplier': {
      const m = /^(?:[xX]\s*(\d[\d.,\s]*)|(\d[\d.,\s]*?)\s*[xX]?)$/.exec(s);
      const n = m === null ? undefined : parseNumber(m[1] ?? m[2] ?? '');
      return n === undefined ? NOT_OK : valid('multiplier', n);
    }
    case 'odds':
      return readOdds(s);
    case 'count':
      return readCount(s, units);
    case 'boolean': {
      const key = s.toLowerCase();
      if (TRUE.has(key)) return valid('boolean', true);
      return FALSE.has(key) ? valid('boolean', false) : NOT_OK;
    }
    case 'text':
      return valid('text', s);
    case 'text_list': {
      // A line break inside the cell separates items too (one game per line).
      const parts = s.split(/[,;\r\n]/).map((i) => i.trim());
      return valid('text_list', [...new Set(parts.filter((i) => i !== ''))]);
    }
    case 'date':
      return readDate(s);
    case 'url':
      return valid('url', s);
    case 'currency': {
      const c = currencyOf(s);
      return c === undefined ? NOT_OK : valid('currency', c);
    }
    default:
      // A kind with no reader (mapping overrides are checked, but never trust the caller).
      return NOT_OK;
  }
}
