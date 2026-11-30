/**
 * Text output of the document CLI (S11), kept apart from cli.ts so it can be tested without a file
 * system, a model or a clock.
 */
import type { Effort } from '@betpromo/parser';
import type { DocumentText, SourceLocation } from '@betpromo/documents';
import type { DocumentFixture, DocumentFixtureProblem } from './fixtures.ts';

/** Typed as a record so a level added to the parser's `Effort` must be added here too. */
const EFFORTS: Readonly<Record<Effort, true>> = { low: true, medium: true, high: true };

/** The `--effort` value of `live`: absent means medium; anything the parser does not accept is refused. */
export function parseEffort(
  value: string | undefined,
): { ok: true; effort: Effort } | { ok: false; message: string } {
  if (value === undefined) return { ok: true, effort: 'medium' };
  if (Object.hasOwn(EFFORTS, value)) return { ok: true, effort: value as Effort };
  return {
    ok: false,
    message: `unknown --effort "${value}": use ${Object.keys(EFFORTS)
      .join(', ')
      .replace(/, (\w+)$/, ' or $1')}`,
  };
}

/** PDF `p2 L5` (page, line on the page), TXT `L12` (line in the file), DOCX `¶3`, sheet `row 4`. */
function locationLabel(location: SourceLocation | undefined): string {
  if (location === undefined) return '-';
  if ('page' in location) return `p${location.page} L${location.line}`;
  if ('row' in location) return `row ${location.row}`;
  if ('line' in location) return `L${location.line}`;
  return `¶${location.paragraph}`;
}

/**
 * One line per text line: `L<n> <location> | <line>`, where `L<n>` numbers the parser's text.
 * This is the text raw_text lines are copied from.
 */
export function textLines(doc: DocumentText): string[] {
  return doc.text
    .split('\n')
    .map((line, i) => `L${i + 1} ${locationLabel(doc.locations[i])} | ${line}`);
}

/**
 * What `check` reports: loader problems, then the kinds of fixture that are still missing. It is
 * ok only when neither exists. Run before S11 is called done, not by the corpus suite.
 */
export function checkFixtures(loaded: {
  fixtures: readonly DocumentFixture[];
  problems: readonly DocumentFixtureProblem[];
}): { ok: boolean; lines: string[] } {
  const lines = loaded.problems.map((p) => `${p.id}: ${p.reason}`);
  const missing: string[] = [];
  if (!loaded.fixtures.some((f) => f.format === 'csv' || f.format === 'xlsx')) {
    missing.push('a spreadsheet fixture');
  }
  if (!loaded.fixtures.some((f) => f.format === 'pdf')) missing.push('a PDF fixture');
  if (missing.length > 0) lines.push(`missing: ${missing.join(', ')}`);
  return { ok: lines.length === 0, lines };
}

export interface LiveLine {
  readonly id: string;
  readonly humanCount: number;
  /** Promotions found; absent when the read failed. */
  readonly found?: number;
  readonly failed?: string;
  readonly costUsd: number;
  /** Absent when the read failed. */
  readonly score?: {
    readonly fieldsCorrect: number;
    readonly fieldsExpected: number;
    readonly rowsCorrect: number;
    readonly componentsExpected: number;
    readonly evidenceTraced: number;
    readonly evidenceTotal: number;
  };
}

/** One fixture's line of the live run. Information only: no pass or fail. */
export function liveLine(l: LiveLine): string {
  const cost = `$${l.costUsd.toFixed(4)}`;
  if (l.failed !== undefined || l.found === undefined || l.score === undefined) {
    return `  ${l.id}: FAILED: ${l.failed ?? 'no result'}, expected ${l.humanCount} promotions, ${cost}`;
  }
  const s = l.score;
  return (
    `  ${l.id}: ${l.found} of ${l.humanCount} promotions, fields ${s.fieldsCorrect}/${s.fieldsExpected}, ` +
    `rows ${s.rowsCorrect}/${s.componentsExpected}, evidence ${s.evidenceTraced}/${s.evidenceTotal}, ${cost}`
  );
}
