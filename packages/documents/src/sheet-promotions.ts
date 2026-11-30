// Spreadsheet rows to promotions (S11). Code only, no model call (owner decision, Option A): the
// column mapping is the whole interpretation of the file, and components get no logic answers.
//
// Rows with the same name (by words, case ignored) are one promotion with one component per row,
// across every sheet, in sheet and row order. A row's raw_text is one `Header: cell` line per
// non-empty cell of a column with a header (a line break in a cell becomes a space), mapped or
// not: an unmapped "Notes" column is still
// what the row says. A column with no header that the user mapped is labelled by its letter
// (`Column C: 35x`), so every value read is traceable to a raw_text line (CLAUDE.md rule 3). The
// document text the raw_text check runs against is the same lines, so the check holds by
// construction and is still run. Validation is the parser gate's (`checkBuilt`), never a copy of
// it. Nothing is guessed (CLAUDE.md rule 2): a cell that cannot be read is left out and listed,
// values that disagree reject the promotion with both values named, and a promotion with a
// rejected row, or with rows on a sheet that was not read, is rejected whole: one offer, many
// components (rule 4), never a partial offer. A row that holds only a name (a section title, a
// footer) states no promotion and is not read. A file that gives no promotion at all is a failed
// read (read.ts), never an empty success.
import type { Vertical } from '@betpromo/domain';
import { checkBuilt } from '@betpromo/parser';
import { readCell } from './cells.ts';
import type { Sheet } from './grid.ts';
import { countUnits, headerKey, targetKind } from './headers.ts';
import {
  columnLetter,
  mapSheet,
  type ColumnMapping,
  type MappingOverride,
  type SheetMapping,
  type SheetOverride,
} from './mapping.ts';
import type { DocumentPromotion } from './types.ts';

/** The end of a `rejected` line for a row that holds only a name (a title, a footer). */
export const NAME_ONLY = 'only a name, no promotion values';

export interface SheetReport {
  readonly mappings: readonly SheetMapping[];
  /** Cells that could not be read, as "row 5, Wagering: 'see terms'". */
  readonly notRead: readonly string[];
  /** Rows and promotions not read, as "row 7: no promotion name" or "<name>: <reason>". */
  readonly rejected: readonly string[];
  /** One entry per component outside the active verticals, as "row 9: sports". */
  readonly droppedVerticals: readonly string[];
}

export type SheetResult =
  | { readonly ok: true; readonly promotions: DocumentPromotion[]; readonly report: SheetReport }
  | { readonly ok: false; readonly reason: string; readonly report: SheetReport };

export type SheetPreview = SheetMapping & { readonly firstRows: readonly (readonly string[])[] };

const PREVIEW_ROWS = 10;
const NO_VERTICAL = 'say which product these promotions are for: the sheet has no product column';

/** Product cell values, compared by the header key rules (case, spacing, punctuation ignored). */
const VERTICAL_NAMES: ReadonlyMap<string, Vertical> = new Map<string, Vertical>([
  ['casino', 'casino'],
  ['slots', 'casino'],
  ['live casino', 'live_casino'],
  ['live', 'live_casino'],
  ['sports', 'sports'],
  ['sportsbook', 'sports'],
  ['betting', 'sports'],
  ['poker', 'poker'],
  ['bingo', 'bingo'],
  ['virtuals', 'virtuals'],
  ['multi', 'multi'],
  ['all', 'multi'],
]);

function verticalOf(text: string): Vertical | undefined {
  const { key, unit } = headerKey(text);
  return unit === '' ? VERTICAL_NAMES.get(key) : undefined;
}

/** A name compared by its words only, case ignored: "welcome  package" is "Welcome Package". */
const nameKey = (name: string): string =>
  name
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();

const isEmpty = (cell: string | undefined): boolean => (cell ?? '').trim() === '';

/**
 * A cell or header on one raw_text line: its line breaks become single spaces. raw_text and the
 * document text it is checked against are built from the same lines, so traceability holds.
 */
const oneLine = (text: string): string => text.replace(/[^\S\r\n]*(?:\r\n|\r|\n)\s*/g, ' ');

/** The header text, or "Column C" for a column with no header that the user mapped. */
const columnLabel = (column: ColumnMapping): string =>
  column.header === '' ? `Column ${columnLetter(column.index)}` : column.header;

/**
 * `$` is written but names no one currency (US, Canadian, Australian ...). `readCell` reads such
 * a cell with no currency, the same as a bare number, so the sign is looked for here.
 */
const writesUnknownCurrency = (text: string): boolean => text.includes('$');

const UNKNOWN_CURRENCY = "currency not read: '$' does not say which currency";

const overrideFor = (sheet: Sheet, mapping?: MappingOverride): SheetOverride | undefined =>
  mapping?.[sheet.name ?? ''];

/** The mapping a sheet is read with: the column mapping, plus the vertical rule. */
function sheetMapping(sheet: Sheet, override: SheetOverride | undefined): SheetMapping {
  const mapping = mapSheet(sheet.rows, sheet.name, override);
  if (mapping.problem !== undefined || mapping.hasVertical || override?.vertical !== undefined) {
    return mapping;
  }
  return { ...mapping, problem: NO_VERTICAL };
}

interface Stated {
  readonly value: unknown;
  /** The cell text, for messages. */
  readonly text: string;
}

/** A money value that was read, and the currency its cell or header states. */
interface Money {
  readonly kind: 'promotion' | 'component';
  readonly field: string;
  readonly code?: string;
  /** The cell writes a currency sign that names no one currency (`$`). */
  readonly unknown: boolean;
  /** "row 2, Min deposit". */
  readonly where: string;
  readonly text: string;
}

interface Row {
  readonly sheet?: string;
  readonly row: number;
  /** "row 2" in a CSV, "Casino row 2" in a named sheet. */
  readonly label: string;
  readonly lines: readonly string[];
  readonly name: string;
  readonly vertical: Vertical;
  readonly promotion: ReadonlyMap<string, Stated>;
  readonly component: Readonly<Record<string, unknown>>;
  readonly money: readonly Money[];
}

interface Collected {
  readonly rows: Row[];
  /** Labels of the named rows rejected for a data problem, by name key. */
  readonly rejectedRows: Map<string, string[]>;
  readonly lines: string[];
  readonly notRead: string[];
  readonly rejected: string[];
}

/** Reads the data rows of one mapped sheet into `out`. */
function readRows(
  sheet: Sheet,
  mapping: SheetMapping,
  override: SheetOverride | undefined,
  out: Collected,
): void {
  const columns = mapping.columns;
  const nameColumn = columns.find((c) => c.target?.kind === 'name');
  const verticalColumn = columns.find((c) => c.target?.kind === 'vertical');

  for (let i = mapping.headerRow ?? sheet.rows.length; i < sheet.rows.length; i++) {
    const cells = sheet.rows[i] as readonly string[];
    if (cells.every((c) => isEmpty(c))) continue;
    const row = i + 1;
    const label = sheet.name === undefined ? `row ${row}` : `${sheet.name} row ${row}`;

    const lines = columns.flatMap((c) => {
      const cell = cells[c.index];
      if (cell === undefined || isEmpty(cell)) return [];
      return [`${oneLine(columnLabel(c))}: ${oneLine(cell)}`];
    });
    out.lines.push(...lines);

    const name = nameColumn === undefined ? '' : (cells[nameColumn.index] ?? '').trim();
    if (name === '') {
      out.rejected.push(`${label}: no promotion name`);
      continue;
    }
    // A name with nothing else (a section title, a footer) states no promotion. It is not a
    // rejected part of an offer either, so a promotion of the same name is still read.
    if (cells.every((c, index) => index === nameColumn?.index || isEmpty(c))) {
      out.rejected.push(`${label}: ${NAME_ONLY}`);
      continue;
    }
    let vertical = override?.vertical;
    if (verticalColumn !== undefined) {
      const text = (cells[verticalColumn.index] ?? '').trim();
      vertical = text === '' ? undefined : verticalOf(text);
      if (vertical === undefined) {
        out.rejected.push(
          text === '' ? `${label}: no product` : `${label}: unknown product '${text}'`,
        );
        const key = nameKey(name);
        out.rejectedRows.set(key, [...(out.rejectedRows.get(key) ?? []), label]);
        continue;
      }
    }
    if (vertical === undefined) {
      throw new Error(
        'invariant broken: a sheet is read only when it has a vertical column or a vertical override',
      );
    }

    const promotion = new Map<string, Stated>();
    const component: Record<string, unknown> = {};
    const money: Money[] = [];
    for (const c of columns) {
      const target = c.target;
      if (target === undefined || (target.kind !== 'promotion' && target.kind !== 'component')) {
        continue;
      }
      const text = (cells[c.index] ?? '').trim();
      if (text === '') continue;
      // Report lines are one line each, like raw_text lines.
      const header = oneLine(columnLabel(c));
      const shown = oneLine(text);
      const kind = targetKind(target);
      const read = readCell(kind, text, countUnits(target.field));
      // A cell stating another currency than its header, or `$` under it, does not say which
      // currency holds.
      const unknown = read.ok && read.currency === undefined && writesUnknownCurrency(text);
      const clash =
        read.ok &&
        target.currency !== undefined &&
        (unknown || (read.currency !== undefined && read.currency !== target.currency));
      if (!read.ok || clash) {
        out.notRead.push(`${label}, ${header}: '${shown}'`);
        continue;
      }
      if (target.kind === 'promotion') {
        promotion.set(target.field, { value: read.value, text: shown });
      } else component[target.field] = read.value;
      if (kind === 'money') {
        const code = read.currency ?? target.currency;
        const where = `${label}, ${header}`;
        const { kind: level, field } = target;
        money.push({
          kind: level,
          field,
          ...(code === undefined ? {} : { code }),
          unknown,
          where,
          text: shown,
        });
      }
    }

    out.rows.push({
      ...(sheet.name === undefined ? {} : { sheet: sheet.name }),
      row,
      label,
      lines,
      name,
      vertical,
      promotion,
      component,
      money,
    });
  }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** "rows 2 (£10) and 3 (£20)", or each row with its sheet when the sheets differ. */
function betweenRows(a: Row, aText: string, b: Row, bText: string): string {
  if (a.sheet !== b.sheet) return `${a.label} (${aText}) and ${b.label} (${bText})`;
  const sheet = a.sheet === undefined ? '' : `${a.sheet} `;
  return `${sheet}rows ${a.row} (${aText}) and ${b.row} (${bText})`;
}

/** The value the rows state for a promotion-level field, or why they disagree. */
function agreed(
  rows: readonly Row[],
  field: string,
): { readonly value?: unknown } | { readonly reason: string } {
  const stating = rows.flatMap((row) => {
    const stated = row.promotion.get(field);
    return stated === undefined ? [] : [{ row, stated }];
  });
  const first = stating[0];
  if (first === undefined) return {};
  const other = stating.find((s) => !same(s.stated.value, first.stated.value));
  if (other === undefined) return { value: first.stated.value };
  const between = betweenRows(first.row, first.stated.text, other.row, other.stated.text);
  return { reason: `${(rows[0] as Row).name}: ${field} differs between ${between}` };
}

/**
 * The row without the money values whose cell states another currency than the promotion's
 * currency column, or writes `$`: the file does not say which currency holds, so they are not
 * read (listed in `notRead`), as a clash with a header unit is.
 */
function withoutClashes(row: Row, currency: string, notRead: string[]): Row {
  const clashing = row.money.filter(
    (m) => m.unknown || (m.code !== undefined && m.code !== currency),
  );
  if (clashing.length === 0) return row;
  const promotion = new Map(row.promotion);
  const component = { ...row.component };
  for (const m of clashing) {
    notRead.push(`${m.where}: '${m.text}'`);
    if (m.kind === 'promotion') promotion.delete(m.field);
    else Reflect.deleteProperty(component, m.field);
  }
  return { ...row, promotion, component, money: row.money.filter((m) => !clashing.includes(m)) };
}

/**
 * The promotion input of a group of rows, or why its rows cannot be one promotion. Cells left
 * out are added to `cells`; the returned `notRead` is what was left out of the promotion itself
 * (its currency, when a money value writes an unknown one).
 */
function buildInput(
  stated: readonly Row[],
  cells: string[],
):
  | { readonly input: Record<string, unknown>; readonly notRead: readonly string[] }
  | { readonly reason: string } {
  const name = (stated[0] as Row).name;
  const column = agreed(stated, 'currency');
  if ('reason' in column) return column;
  const currency = column.value;
  const rows =
    typeof currency === 'string' ? stated.map((r) => withoutClashes(r, currency, cells)) : stated;

  const fields: Record<string, unknown> = {};
  const names = [...new Set(rows.flatMap((r) => [...r.promotion.keys()]))];
  for (const field of names) {
    const result = agreed(rows, field);
    if ('reason' in result) return result;
    if ('value' in result) fields[field] = result.value;
  }

  // The domain has one currency per promotion, and it applies to every money value: a currency
  // column wins, otherwise the currency every money value that states one agrees on. A value
  // written in `$` has a currency that is not known, so the promotion's currency is not read.
  const notRead: string[] = [];
  if (!('currency' in fields)) {
    const stated = rows.flatMap((r) =>
      r.money.flatMap((m) => (m.code === undefined ? [] : [{ code: m.code, where: m.where }])),
    );
    const first = stated[0];
    const other = stated.find((c) => c.code !== first?.code);
    if (first !== undefined && other !== undefined) {
      return {
        reason: `${name}: currencies differ: ${first.code} (${first.where}) and ${other.code} (${other.where})`,
      };
    }
    if (rows.some((r) => r.money.some((m) => m.unknown)))
      notRead.push(`${name}: ${UNKNOWN_CURRENCY}`);
    else if (first !== undefined) fields['currency'] = first.code;
  }

  return {
    notRead,
    input: {
      name,
      raw_text: rows.flatMap((r) => r.lines).join('\n'),
      ...fields,
      components: rows.map((r) => ({ vertical: r.vertical, logic: {}, ...r.component })),
    },
  };
}

/**
 * The names on sheets that were not read, by name key, each with "sheet <sheet> was not read:
 * <problem>". A promotion with rows on such a sheet would be read as a smaller offer, so it is
 * rejected (rule 4). A sheet whose names cannot be told (no header row, or not exactly one name
 * column) gets one line in `rejected` instead.
 */
function unreadSheetNames(
  sheets: readonly Sheet[],
  mappings: readonly SheetMapping[],
  rejected: string[],
): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  sheets.forEach((sheet, i) => {
    const mapping = mappings[i];
    if (mapping?.problem === undefined) return;
    const what = `sheet ${sheet.name ?? ''} was not read: ${mapping.problem}`;
    const nameColumns = mapping.columns.filter((c) => c.target?.kind === 'name');
    const nameColumn = nameColumns[0];
    if (mapping.headerRow === undefined || nameColumns.length !== 1 || nameColumn === undefined) {
      rejected.push(what);
      return;
    }
    for (const cells of sheet.rows.slice(mapping.headerRow)) {
      const key = nameKey(cells[nameColumn.index] ?? '');
      if (key !== '' && !names.has(key)) names.set(key, what);
    }
  });
  return names;
}

/** Every sheet's mapping and first rows, exactly as `sheetPromotions` would read them. */
export function previewSheets(
  sheets: readonly Sheet[],
  mapping?: MappingOverride,
): readonly SheetPreview[] {
  return sheets.map((sheet) => ({
    ...sheetMapping(sheet, overrideFor(sheet, mapping)),
    firstRows: sheet.rows.slice(0, PREVIEW_ROWS),
  }));
}

export function sheetPromotions(
  sheets: readonly Sheet[],
  opts: { readonly verticals: ReadonlySet<Vertical>; readonly mapping?: MappingOverride },
): SheetResult {
  const collected: Collected = {
    rows: [],
    rejectedRows: new Map(),
    lines: [],
    notRead: [],
    rejected: [],
  };
  const mappings = sheets.map((sheet) => {
    const override = overrideFor(sheet, opts.mapping);
    const mapping = sheetMapping(sheet, override);
    if (mapping.problem === undefined) readRows(sheet, mapping, override, collected);
    return mapping;
  });
  const droppedVerticals: string[] = [];
  const report = (): SheetReport => ({
    mappings,
    notRead: collected.notRead,
    rejected: collected.rejected,
    droppedVerticals,
  });

  const firstProblem = mappings[0]?.problem;
  if (mappings.every((m) => m.problem !== undefined)) {
    return { ok: false, reason: firstProblem ?? 'the file has no sheets', report: report() };
  }

  const unread = unreadSheetNames(sheets, mappings, collected.rejected);

  const groups = new Map<string, Row[]>();
  for (const row of collected.rows) {
    const key = nameKey(row.name);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  const text = collected.lines.join('\n');
  const promotions: DocumentPromotion[] = [];
  for (const [key, rows] of groups) {
    // A row of this offer was not read: the rest would misstate it as a smaller offer.
    const missing = collected.rejectedRows.get(key);
    if (missing !== undefined) {
      const which = missing.length === 1 ? `${missing[0]} was` : `${missing.join(', ')} were`;
      collected.rejected.push(`${(rows[0] as Row).name}: not read because ${which} rejected`);
      continue;
    }
    const unreadSheet = unread.get(key);
    if (unreadSheet !== undefined) {
      collected.rejected.push(`${(rows[0] as Row).name}: not read because ${unreadSheet}`);
      continue;
    }
    const built = buildInput(rows, collected.notRead);
    if ('reason' in built) {
      collected.rejected.push(built.reason);
      continue;
    }
    const check = checkBuilt(built.input, { verticals: opts.verticals, text });
    if (check.ok || check.outOfScope === true) {
      for (const r of rows) {
        if (!opts.verticals.has(r.vertical)) droppedVerticals.push(`${r.label}: ${r.vertical}`);
      }
    }
    if (check.ok) {
      const sources = rows.map((r) =>
        r.sheet === undefined ? { row: r.row } : { sheet: r.sheet, row: r.row },
      );
      promotions.push({ promotion: check.promotion, sources });
      collected.notRead.push(...built.notRead);
    } else if (check.outOfScope !== true) {
      collected.rejected.push(`${(rows[0] as Row).name}: ${check.reasons.join('; ')}`);
    }
  }

  return { ok: true, promotions, report: report() };
}
