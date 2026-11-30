// Grids from CSV and XLSX (S11): both formats become sheets of trimmed text cells, so the
// column mapper reads one shape. A row keeps its position (an empty row stays empty), so a
// row's index + 1 is its row number in the file. No value is converted or guessed here:
// a cell is the text the file shows, except dates, which become YYYY-MM-DD.
// A "row" is the spreadsheet record number (what Excel shows), not the physical line number:
// a quoted CSV cell that contains a line break is still one row.
import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { csvDelimiter } from './detect.ts';

export interface Sheet {
  readonly name?: string;
  readonly rows: readonly (readonly string[])[];
}

/** Parse CSV text (comma, semicolon or tab separated) into one unnamed sheet. */
export function readCsv(text: string): Sheet[] {
  const records: string[][] = parse(text, {
    delimiter: csvDelimiter(text) ?? ',',
    relax_column_count: true,
    relax_quotes: true,
    skip_empty_lines: false,
    bom: true,
  });
  return [{ rows: records.map((record) => record.map((cell) => cell.trim())) }];
}

// exceljs does not apply number formats to `cell.text`, so two cases are handled here.
// 1. Any format with a `%` outside literals (`"..."`, a `\x` escape, a `[...]` section) is a
//    percent format: the text is value x 100 followed by `%`. The raw fraction would read as a
//    wrong number (1 for 100%). A literal `%` (`0\%`) is only shown, the value is not scaled.
//    Known limit: exceljs 4.4 drops every `\` escape when it loads a workbook, so a `0\%` stored
//    in the file reaches this code as `0%` and cannot be told apart from a real percent format.
// 2. Plain decimal formats (`0`, `0.00`, `#,##0.00`) get their decimals and separators.
// Other formats (currency, custom) keep exceljs's raw number text: losing a symbol is an
// omission, a wrong number is not.
const PLAIN_FORMAT = /^([#0,]+)(?:\.(0+))?$/;
const LITERALS = /"[^"]*"|\\.|\[[^\]]*\]/g;

/** The cell's value; for a formula cell, the result Excel stored with it. */
function valueOf(cell: ExcelJS.Cell): ExcelJS.CellValue | undefined {
  return typeof cell.value === 'object' && cell.value !== null && 'result' in cell.value
    ? cell.value.result
    : cell.value;
}

function formattedNumber(cell: ExcelJS.Cell): string | undefined {
  const value = valueOf(cell);
  return typeof value === 'number' ? numberText(value, cell.numFmt ?? '') : undefined;
}

/** The text a number format shows for `value`, or undefined to keep exceljs's raw number text. */
export function numberText(value: number, format: string): string | undefined {
  if (format.replace(LITERALS, '').includes('%')) {
    return `${Number((value * 100).toPrecision(12))}%`;
  }
  const match = PLAIN_FORMAT.exec(format.split(';')[0] ?? '');
  if (!match || match[1] === undefined) return undefined;
  const digits = match[2]?.length ?? 0;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: match[1].includes(','),
  });
}

function cellText(cell: ExcelJS.Cell): string {
  // A merged range keeps its value in its first (master) cell. A merge over several rows is
  // structure the file states, so the text is filled down in the master's column (a name merged
  // over three rows names all three). Other columns of the range, and every cell of a one-row
  // (horizontal) merge, stay empty: a section title merged across a row must stay a name-only
  // row, never become a promotion whose every column holds the title.
  if (cell.type === ExcelJS.ValueType.Merge) {
    const master = cell.master;
    return master !== cell && master.col === cell.col ? cellText(master) : '';
  }
  const value = valueOf(cell);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return (formattedNumber(cell) ?? cell.text).trim();
}

/** Read every worksheet of an XLSX workbook, in workbook order. */
export async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const workbook = new ExcelJS.Workbook();
  // exceljs types `load` as taking an ArrayBuffer but reads a Uint8Array/Buffer just as well.
  await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  return workbook.worksheets.map((worksheet) => {
    const rows: string[][] = [];
    for (let r = 1; r <= worksheet.rowCount; r++) {
      const row = worksheet.getRow(r);
      const cells: string[] = [];
      for (let c = 1; c <= row.cellCount; c++) cells.push(cellText(row.getCell(c)));
      while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
      rows.push(cells);
    }
    return { name: worksheet.name, rows };
  });
}
