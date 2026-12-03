/**
 * The calculator as a CSV file (owner request, 2026-12-03): the assumptions, the draft values the
 * manager tried, the table with its arrows in words, and the model's limits, so colleagues see the
 * numbers with what they rest on. A missing value says so; it is never left blank.
 */
import type { CompareRow } from './compare-table.ts';

export interface CsvInput {
  readonly columns: readonly { readonly party: string; readonly name: string }[];
  /** [label, value] as the panel shows them. */
  readonly assumptions: readonly (readonly [string, string])[];
  /** [field, the draft's value, the tried value]. */
  readonly tried: readonly (readonly [string, string, string])[];
  readonly rows: readonly CompareRow[];
  readonly notes: readonly string[];
}

export const CSV_NOTHING = 'nothing to show';
const ARROW = { up: '↑', down: '↓', same: '=' } as const;

/** One CSV field: quoted when it holds a comma, a quote or a line break. */
function field(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const line = (fields: readonly string[]): string => fields.map(field).join(',');

export function calculatorCsv(input: CsvInput): string {
  const lines: string[] = [
    'Assumptions',
    ...input.assumptions.map((a) => line(a)),
    '',
    line(['Your draft: tried values', 'Draft', 'Tried']),
    ...input.tried.map((t) => line(t)),
    '',
    line(['Term', ...input.columns.map((c) => `${c.party} · ${c.name}`)]),
    ...input.rows.map((row) =>
      line([
        row.label,
        ...row.cells.map((cell, i) => {
          if (cell === undefined) return CSV_NOTHING;
          const trend = row.trend?.[i];
          return trend === undefined ? cell : `${cell} (${ARROW[trend.direction]} ${trend.text})`;
        }),
      ]),
    ),
    '',
    ...input.notes,
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

/** Hands the file to the browser as a download. */
export function downloadCsv(csv: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
