// Header row and column mapping for one sheet (S11). Spreadsheets are read by code only, so the
// mapping is the whole interpretation of the file: it is returned in the report, and the user can
// override the header row and each column. A sheet whose mapping is ambiguous or incomplete is
// not read; it carries a `problem` instead (never "pick one", never an empty result that looks fine).
import type { Vertical } from '@betpromo/domain';
import {
  headerTarget,
  isReadableTarget,
  knownHeaderExamples,
  targetLabel,
  type ColumnTarget,
} from './headers.ts';

export { MAPPABLE_FIELDS } from './headers.ts';
export type { ColumnTarget, MappableField } from './headers.ts';

export interface ColumnMapping {
  readonly index: number;
  readonly header: string;
  readonly target?: ColumnTarget;
}

export interface SheetMapping {
  readonly sheet?: string;
  /** 1-based position in `rows`. */
  readonly headerRow?: number;
  /** Every row that qualifies as a header row within the scan window (1-based). */
  readonly candidates: readonly number[];
  readonly columns: readonly ColumnMapping[];
  /** True when a column maps to the vertical. */
  readonly hasVertical: boolean;
  readonly problem?: string;
}

export interface SheetOverride {
  readonly headerRow?: number;
  /** Column index (0-based) to target; `null` leaves the column not mapped. */
  readonly columns?: Readonly<Record<number, ColumnTarget | null>>;
  readonly vertical?: Vertical;
}

/** Key: sheet name. A CSV file has one unnamed sheet, keyed ''. */
export type MappingOverride = Readonly<Record<string, SheetOverride>>;

const SCAN_ROWS = 20;
const EXAMPLE_COUNT = 8;
/** Excel's column limit (A to XFD). No sheet has more columns, so no override can point past it. */
const MAX_COLUMNS = 16_384;

/** 0 → A, 25 → Z, 26 → AA. */
export function columnLetter(index: number): string {
  let n = index;
  let letters = '';
  for (;;) {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
    if (n < 0) return letters;
  }
}

const isEmptyRow = (row: readonly string[]): boolean => row.every((c) => c.trim() === '');

/** A header row has at least two known headers, one of them a promotion name column. */
function qualifies(row: readonly string[]): boolean {
  const targets = row.map((c) => headerTarget(c.trim())).filter((t) => t !== undefined);
  return targets.length >= 2 && targets.some((t) => t.kind === 'name');
}

function joinLetters(letters: readonly string[]): string {
  return letters.length === 2
    ? `${letters[0]} and ${letters[1]}`
    : `${letters.slice(0, -1).join(', ')} and ${letters.at(-1)}`;
}

function duplicateProblem(columns: readonly ColumnMapping[]): string | undefined {
  const byField = new Map<string, number[]>();
  for (const c of columns) {
    if (c.target === undefined) continue;
    const label = targetLabel(c.target);
    byField.set(label, [...(byField.get(label) ?? []), c.index]);
  }
  for (const [label, indexes] of byField) {
    if (indexes.length < 2) continue;
    const verb = indexes.length === 2 ? 'both map' : 'all map';
    return `columns ${joinLetters(indexes.map(columnLetter))} ${verb} to ${label}`;
  }
  return undefined;
}

/** An override target the cell readers cannot read (S10d sends targets from a user). */
function unreadableProblem(columns: readonly ColumnMapping[]): string | undefined {
  const bad = columns.find((c) => c.target !== undefined && !isReadableTarget(c.target));
  if (bad?.target === undefined) return undefined;
  const target = bad.target as { readonly kind: string; readonly field?: string };
  return `column ${columnLetter(bad.index)}: ${target.field ?? target.kind} cannot be read from a cell`;
}

export function mapSheet(
  rows: readonly (readonly string[])[],
  sheet: string | undefined,
  override?: SheetOverride,
): SheetMapping {
  const base = sheet === undefined ? {} : { sheet };

  // Scan window: the first 20 non-empty rows. Row numbers still count empty rows, so they match the file.
  const candidates: number[] = [];
  let scanned = 0;
  for (let i = 0; i < rows.length && scanned < SCAN_ROWS; i++) {
    const row = rows[i] as readonly string[];
    if (isEmptyRow(row)) continue;
    scanned++;
    if (qualifies(row)) candidates.push(i + 1);
  }

  const headerRow = override?.headerRow ?? candidates[0];
  if (headerRow === undefined) {
    return {
      ...base,
      candidates,
      columns: [],
      hasVertical: false,
      problem: `no header row found in the first ${SCAN_ROWS} rows; known headers include: ${knownHeaderExamples(EXAMPLE_COUNT).join(', ')}, …`,
    };
  }
  const row = rows[headerRow - 1];
  if (row === undefined || isEmptyRow(row)) {
    return {
      ...base,
      headerRow,
      candidates,
      columns: [],
      hasVertical: false,
      problem: `header row ${headerRow} is empty or outside the sheet`,
    };
  }

  const overrides = override?.columns ?? {};
  // An override index comes from the user (the S10d correction screen), so it is checked before
  // it sizes anything: a sheet has at most MAX_COLUMNS columns.
  const outside = Object.keys(overrides).find((key) => {
    const i = Number(key);
    return !Number.isInteger(i) || i < 0 || i >= MAX_COLUMNS;
  });
  if (outside !== undefined) {
    return {
      ...base,
      headerRow,
      candidates,
      columns: [],
      hasVertical: false,
      problem: `override column ${outside} is outside the sheet (columns 0 to ${MAX_COLUMNS - 1}, A to ${columnLetter(MAX_COLUMNS - 1)})`,
    };
  }
  // A user may map a column past the end of the header row (its header cell is empty).
  const indexes = Object.keys(overrides).map(Number);
  const width = Math.max(row.length, ...indexes.map((i) => i + 1));
  const columns: ColumnMapping[] = Array.from({ length: width }, (_, index) => index).flatMap(
    (index) => {
      const header = (row[index] ?? '').trim();
      const target = index in overrides ? overrides[index] : headerTarget(header);
      if (header === '' && target == null) return [];
      return [target == null ? { index, header } : { index, header, target }];
    },
  );

  const hasVertical = columns.some((c) => c.target?.kind === 'vertical');
  const problem =
    unreadableProblem(columns) ??
    duplicateProblem(columns) ??
    (columns.some((c) => c.target?.kind === 'name') ? undefined : 'no promotion name column');
  return {
    ...base,
    headerRow,
    candidates,
    columns,
    hasVertical,
    ...(problem === undefined ? {} : { problem }),
  };
}
