/**
 * Line ranges (design 2026-11-15, raw_text by line ranges): in item mode the model is given the
 * page text with a global number on every line and returns where each promotion's wording is, as
 * line ranges. Code copies those lines as the promotion's raw_text, so raw_text is verbatim page
 * text by construction and the model never pays output tokens to copy it.
 */

/** "12| text" — the line number and "| " are not page text. An empty line is "12|". */
const PREFIX = /^(\d+)\|(?: |$)/;

/** A reduced-text line's "#"/"- " marker. */
const MARKER = /^\s*(#{1,6}|-)\s+/;

export interface LineRange {
  readonly from: number;
  readonly to: number;
}

/** Every line of the text with its number, starting at `first`. */
export function numberLines(text: string, first = 1): string {
  return text
    .split('\n')
    .map((line, i) => (line === '' ? `${first + i}|` : `${first + i}| ${line}`))
    .join('\n');
}

/** The numbered lines of a (part of a) numbered page, by their global number. */
export function pageLines(numbered: string): ReadonlyMap<number, string> {
  const lines = new Map<number, string>();
  for (const line of numbered.split('\n')) {
    const match = PREFIX.exec(line);
    if (match?.[1] !== undefined) lines.set(Number(match[1]), line.slice(match[0].length));
  }
  return lines;
}

/** The page text without line numbers; text without numbers is returned unchanged. */
export function plainText(numbered: string): string {
  return numbered
    .split('\n')
    .map((line) => line.replace(PREFIX, ''))
    .join('\n');
}

const isRange = (v: unknown): v is LineRange =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.keys(v).length === 2 &&
  Number.isInteger((v as Record<string, unknown>)['from']) &&
  Number.isInteger((v as Record<string, unknown>)['to']);

/**
 * The text of the given line ranges: the lines in page order, markers removed, empty lines left
 * out, nothing reworded. Ranges out of order are sorted; anything else wrong is a reason.
 */
export function textOfRanges(
  ranges: unknown,
  lines: ReadonlyMap<number, string>,
): { ok: true; text: string } | { ok: false; reason: string } {
  const fail = (reason: string) => ({ ok: false as const, reason });
  if (!Array.isArray(ranges) || ranges.length === 0) {
    return fail('give at least one line range {"from": n, "to": m}');
  }
  if (!ranges.every(isRange)) return fail('every range is {"from": n, "to": m} with whole numbers');
  const sorted = [...ranges].sort((a, b) => a.from - b.from);
  const out: string[] = [];
  let last = 0;
  for (const { from, to } of sorted) {
    if (from > to) return fail(`range ${from}-${to}: "from" is after "to"`);
    if (from <= last) return fail(`range ${from}-${to} overlaps the range before it`);
    for (let n = from; n <= to; n += 1) {
      const line = lines.get(n);
      if (line === undefined) return fail(`line ${n} is not in the page text you were given`);
      const text = line.replace(MARKER, '').trim();
      if (text !== '') out.push(text);
    }
    last = to;
  }
  if (out.length === 0) return fail('the ranges hold only empty lines');
  return { ok: true, text: out.join('\n') };
}
