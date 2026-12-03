/**
 * A flag's detail in plain words. The compliance engine writes field keys and component numbers
 * into the detail of REQUIRED_FIELD and CONDITIONAL_FIELD flags ("Not stated: max_bonus
 * (component 1).", "ends_on is stated but expiry_days is not (promotion)."); the screens never
 * show a field key (design 2026-12-01, "Field labels"). Field keys become the shared plain labels
 * (`fieldLabel`, packages/alert/src/format.ts) and "component N" becomes "part N".
 *
 * The report carries no field names beside the text, so the two detail shapes the engine writes
 * (packages/compliance/src/fields.ts) are parsed here; any other detail, and any text that does
 * not match those shapes, is returned unchanged. Pure and client-safe: every compliance panel
 * (own promotions, generated promotions) shows flags through this one helper.
 */
import { fieldLabel } from '@/components/promotion/logic-words.ts';

/** The part of a flag this helper reads. */
export interface FlagText {
  readonly template: string;
  readonly detail: string;
}

const quoted = (field: string): string => `“${fieldLabel(field.trim())}”`;

/** "a or b" of field keys → "“A” or “B”". */
const fieldList = (names: string): string => names.split(' or ').map(quoted).join(' or ');

const andList = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`;

/** "promotion" → "the promotion"; "component 1" → "part 1"; "component 1, 2" → "parts 1 and 2". */
export function plainWhere(where: string): string {
  if (where === 'promotion') return 'the promotion';
  const match = /^component ([\d, ]+)$/.exec(where);
  if (match?.[1] === undefined) return where;
  const numbers = match[1]
    .split(',')
    .map((n) => n.trim())
    .filter((n) => n !== '');
  return `${numbers.length === 1 ? 'part' : 'parts'} ${andList(numbers)}`;
}

const MISSING_ITEM = /^(.+) \((promotion|component [\d, ]+)\)$/;
const CONDITIONAL = /^(\S+) is stated but (.+) is not \((promotion|component [\d, ]+)\)\.$/;

function requiredDetail(detail: string): string | undefined {
  if (!detail.startsWith('Not stated: ') || !detail.endsWith('.')) return undefined;
  const items = detail.slice('Not stated: '.length, -1).split('; ');
  const plain: string[] = [];
  for (const item of items) {
    const match = MISSING_ITEM.exec(item);
    if (match?.[1] === undefined || match[2] === undefined) return undefined;
    plain.push(`${fieldList(match[1])} (${plainWhere(match[2])})`);
  }
  return `Not stated: ${plain.join('; ')}.`;
}

function conditionalDetail(detail: string): string | undefined {
  const match = CONDITIONAL.exec(detail);
  if (match?.[1] === undefined || match[2] === undefined || match[3] === undefined) {
    return undefined;
  }
  return `${quoted(match[1])} is stated but ${fieldList(match[2])} is not (${plainWhere(match[3])}).`;
}

/** The flag's detail as the screens show it. */
export function plainDetail(flag: FlagText): string {
  const plain =
    flag.template === 'REQUIRED_FIELD'
      ? requiredDetail(flag.detail)
      : flag.template === 'CONDITIONAL_FIELD'
        ? conditionalDetail(flag.detail)
        : undefined;
  return plain ?? flag.detail;
}
