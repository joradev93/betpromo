// Known spreadsheet header names (S11). This table is the single place header names are defined.
//
// CLAUDE.md rule 2 shapes it: a column that is not recognised is left "not mapped", which is
// honest; a wrong mapping is silent data corruption. So an entry exists only when the header text
// alone clearly names the field in casino and live casino promotions (the MVP scope). Fields whose
// kind the cell readers cannot read (contribution maps, deposit tiers, ranges) are never listed.
//
// Units. A header may carry a unit in brackets: `Min deposit (£)`, `Max win (EUR)`, `Expiry (days)`,
// `Wagering (x)`. A currency unit sets the currency of a money column. Any other unit is part of the
// header's meaning: it is looked up together with the name, so `Expiry (days)` finds the entry
// "expiry days" and `Expiry (hours)` finds nothing. A currency code counts only in upper case as
// written (`(EUR)`, not `(eur)`). A `count` cell may carry only the field's own unit word
// (`countUnits`), so a count header must name the unit the field uses (days, spins).
import { FIELD_KIND, type ComponentFieldName } from '@betpromo/domain';
import { currencyOf, isCellKind, type CellKind } from './cells.ts';

export type PromotionColumnField =
  | 'min_deposit'
  | 'currency'
  | 'terms_url'
  | 'new_customers_only'
  | 'country_restrictions'
  | 'starts_on'
  | 'ends_on';

export type ColumnTarget =
  | { readonly kind: 'name' }
  | { readonly kind: 'vertical' }
  | {
      readonly kind: 'promotion';
      readonly field: PromotionColumnField;
      readonly currency?: string;
    }
  | { readonly kind: 'component'; readonly field: ComponentFieldName; readonly currency?: string };

/** The cell kind of each promotion-level column (see `parsedPromotionInputSchema`). */
export const PROMOTION_FIELD_KIND: Readonly<Record<PromotionColumnField, CellKind>> = {
  min_deposit: 'money',
  currency: 'currency',
  terms_url: 'url',
  new_customers_only: 'boolean',
  country_restrictions: 'text_list',
  starts_on: 'date',
  ends_on: 'date',
};

interface KnownHeader {
  /** Header names as an operator would write them. The first is shown in "not found" messages. */
  readonly names: readonly string[];
  readonly target: ColumnTarget;
}

const component = (field: ComponentFieldName): ColumnTarget => ({ kind: 'component', field });
const promotion = (field: PromotionColumnField): ColumnTarget => ({ kind: 'promotion', field });

export const KNOWN_HEADERS: readonly KnownHeader[] = [
  {
    names: [
      'Promotion',
      'Promotion name',
      'Promo',
      'Promo name',
      'Offer',
      'Offer name',
      'Bonus name',
      'Name',
      'Title',
    ],
    target: { kind: 'name' },
  },
  {
    names: [
      'Wagering',
      'WR',
      'Wagering requirement',
      'Wagering requirements',
      'Wager requirement',
      'Wager requirements',
      'Playthrough',
      'Rollover',
    ],
    target: component('wagering_requirement'),
  },
  {
    names: ['Max win', 'Maximum win', 'Win cap', 'Max winnings', 'Maximum winnings'],
    target: component('max_win'),
  },
  { names: ['Min deposit', 'Minimum deposit'], target: promotion('min_deposit') },
  {
    names: ['Free spins', 'Spins', 'Number of spins', 'Spins count'],
    target: component('spins_count'),
  },
  { names: ['Vertical', 'Product', 'Product type', 'Category'], target: { kind: 'vertical' } },
  { names: ['Spin value', 'Free spin value', 'Value per spin'], target: component('spin_value') },
  { names: ['Max bonus', 'Maximum bonus', 'Bonus cap'], target: component('max_bonus') },
  {
    names: ['Match percent', 'Match percentage', 'Match %'],
    target: component('match_percent'),
  },
  {
    names: ['Cashback percent', 'Cashback percentage', 'Cashback %'],
    target: component('cashback_percent'),
  },
  {
    names: ['Expiry days', 'Expiry in days', 'Days to expiry', 'Bonus expiry days'],
    target: component('expiry_days'),
  },
  { names: ['Duration days'], target: component('duration_days') },
  {
    names: ['Eligible games', 'Eligible game', 'Games eligible', 'Qualifying games'],
    target: component('eligible_games'),
  },
  {
    names: ['Max bet', 'Maximum bet', 'Max stake', 'Maximum stake'],
    target: component('max_stake'),
  },
  {
    names: ['Min bet', 'Minimum bet', 'Min stake', 'Minimum stake'],
    target: component('min_stake'),
  },
  { names: ['Wager free', 'Wagering free'], target: component('is_wager_free') },
  { names: ['Deposit required'], target: component('deposit_required') },
  { names: ['Currency'], target: promotion('currency') },
  {
    names: ['Terms link', 'Terms URL', 'T&Cs link', 'T&Cs URL', 'Terms and conditions link'],
    target: promotion('terms_url'),
  },
  {
    names: ['New customers only', 'New players only', 'New customer only', 'New player only'],
    target: promotion('new_customers_only'),
  },
  {
    names: [
      'Country restrictions',
      'Restricted countries',
      'Excluded countries',
      'Blocked countries',
    ],
    target: promotion('country_restrictions'),
  },
  { names: ['Start date', 'Starts on', 'Valid from'], target: promotion('starts_on') },
  // `Expiry date` is not listed: it often means when the bonus expires after it is credited, not
  // when the promotion ends, so a wrong mapping would be silent (CLAUDE.md rule 2).
  { names: ['End date', 'Ends on', 'Valid until', 'Valid to'], target: promotion('ends_on') },
];

/**
 * Header text → comparison key and the unit written in brackets, if any. `written` is the unit
 * as the file writes it (case kept), because a currency code counts only in upper case.
 */
export function headerKey(header: string): {
  readonly key: string;
  readonly unit: string;
  readonly written: string;
} {
  const units: string[] = [];
  const outside = header.normalize('NFKC').replace(/[([]([^)\]]*)[)\]]/g, (_m, inner: string) => {
    units.push(inner);
    return ' ';
  });
  const clean = (s: string): string =>
    s.toLowerCase().replace(/[*.:]/g, '').replace(/\s+/g, ' ').trim();
  return { key: clean(outside), unit: clean(units.join(' ')), written: units.join(' ').trim() };
}

const LOOKUP: ReadonlyMap<string, ColumnTarget> = new Map(
  KNOWN_HEADERS.flatMap((h) => h.names.map((n) => [headerKey(n).key, h.target] as const)),
);

const DAY_UNITS: readonly string[] = ['day', 'days'];
const SPIN_UNITS: readonly string[] = ['spin', 'spins', 'fs', 'free spins'];

/**
 * The unit words a `count` cell of a field may carry: the field's own unit only. "7 days" is read
 * under an expiry in days, "48 hours" is not; a count with no unit of its own takes no unit word.
 */
export function countUnits(field: string): readonly string[] {
  if (field.endsWith('_days')) return DAY_UNITS;
  return field === 'spins_count' || field === 'spins_per_day' ? SPIN_UNITS : [];
}

/** The cell kind of a target; name and vertical columns hold plain text. */
export function targetKind(target: ColumnTarget): CellKind {
  switch (target.kind) {
    case 'name':
    case 'vertical':
      return 'text';
    case 'promotion':
      return PROMOTION_FIELD_KIND[target.field];
    case 'component':
      return FIELD_KIND[target.field] as CellKind;
  }
}

/** The field a target fills, for messages and duplicate checks. */
export function targetLabel(target: ColumnTarget): string {
  return target.kind === 'name' || target.kind === 'vertical' ? target.kind : target.field;
}

export interface MappableField {
  readonly level: 'promotion' | 'component';
  readonly field: string;
  readonly kind: CellKind;
}

/**
 * Every promotion and component field a column can be mapped to by hand, with its cell kind: the
 * choices a mapping screen offers. Fields whose kind needs more than one cell are not listed.
 */
export const MAPPABLE_FIELDS: readonly MappableField[] = [
  ...Object.entries(PROMOTION_FIELD_KIND).map(([field, kind]) => ({
    level: 'promotion' as const,
    field,
    kind,
  })),
  ...Object.entries(FIELD_KIND).flatMap(([field, kind]: [string, string]) =>
    isCellKind(kind) ? [{ level: 'component' as const, field, kind }] : [],
  ),
];

/**
 * True when the cell readers can read the target. A mapping override comes from outside the
 * code (a user, S10d), so its target is checked before any cell is read.
 */
export function isReadableTarget(target: ColumnTarget): boolean {
  if (target.kind === 'name' || target.kind === 'vertical') return true;
  const field: string = target.field;
  return MAPPABLE_FIELDS.some((m) => m.level === target.kind && m.field === field);
}

/** The target a header names, or undefined when it is not a known header (not mapped). */
export function headerTarget(header: string): ColumnTarget | undefined {
  const { key, unit, written } = headerKey(header);
  if (key === '') return undefined;
  if (unit === '') return LOOKUP.get(key);

  // An ISO code in upper case as written, £ or €. `$` states none.
  const currency = currencyOf(written);
  if (currency !== undefined) {
    const target = LOOKUP.get(key);
    if (target === undefined || targetKind(target) !== 'money') return undefined;
    return target.kind === 'promotion' || target.kind === 'component'
      ? { ...target, currency }
      : undefined;
  }

  // "x" and "%" restate the kind; any other unit is part of the name ("expiry days").
  const combined = LOOKUP.get(`${key} ${unit}`);
  if (combined !== undefined) return combined;
  const kind = unit === 'x' ? 'multiplier' : unit === '%' ? 'percent' : undefined;
  const target = LOOKUP.get(key);
  return kind !== undefined && target !== undefined && targetKind(target) === kind
    ? target
    : undefined;
}

/** The first `count` known header names, one per entry, for "no header row" messages. */
export function knownHeaderExamples(count: number): readonly string[] {
  return KNOWN_HEADERS.slice(0, count).map((h) => h.names[0] as string);
}
