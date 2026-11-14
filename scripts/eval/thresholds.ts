/**
 * The S03 thresholds (gate G7, confirmed by the owner on 2026-11-14). Frozen: a test asserts they
 * equal the ratified rows of docs/05-execution-plan.md, so they cannot drift (AGENTS.md rule 2).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FixtureScore } from './score.ts';

export const THRESHOLDS = {
  field: 0.9,
  type: 0.95,
  rawText: 1,
  invented: 0,
  truncation: 0,
} as const;

const PLAN = fileURLToPath(new URL('../../docs/05-execution-plan.md', import.meta.url));

/** Reads the confirmed S03 rows from the execution plan's threshold table. */
export function ratifiedS03Thresholds(): typeof THRESHOLDS {
  const rows = readFileSync(PLAN, 'utf8')
    .split('\n')
    .filter((l) => /^\|\s*S03\s*\|/.test(l) && l.includes('☑'));
  const num = (pattern: RegExp): number => {
    const row = rows.find((r) => pattern.test(r));
    const value = row === undefined ? undefined : /[≥=]\s*(\d+)(%?)/.exec(row);
    if (value === undefined || value === null)
      throw new Error(`no confirmed S03 row for ${String(pattern)}`);
    return value[2] === '%' ? Number(value[1]) / 100 : Number(value[1]);
  };
  return {
    field: num(/field-level accuracy/),
    type: num(/type classification accuracy/),
    rawText: num(/raw_text` coverage/),
    invented: num(/does not state/),
    truncation: num(/truncation/),
  } as typeof THRESHOLDS;
}

const share = (n: number, d: number): number => (d === 0 ? 0 : n / d);
const pct = (x: number): string => `${(100 * x).toFixed(2)}%`;

/** Every missed threshold, by name; empty means S03 passes. */
export function checkThresholds(
  s: FixtureScore,
  longest: { expected: number; actual: number },
): string[] {
  const misses: string[] = [];
  const field = share(s.fieldsCorrect, s.fieldsExpected);
  const type = share(s.typesCorrect, s.componentsExpected);
  const raw = share(s.rawTextPresent, s.promotionsMatched);
  const truncation = Math.max(0, longest.expected - longest.actual);
  if (field < THRESHOLDS.field)
    misses.push(`field accuracy ${pct(field)} < ${pct(THRESHOLDS.field)}`);
  if (type < THRESHOLDS.type) misses.push(`type accuracy ${pct(type)} < ${pct(THRESHOLDS.type)}`);
  if (raw < THRESHOLDS.rawText)
    misses.push(`raw_text coverage ${pct(raw)} < ${pct(THRESHOLDS.rawText)}`);
  if (s.invented.length > THRESHOLDS.invented) {
    misses.push(`invented fields ${s.invented.length} > ${THRESHOLDS.invented}`);
  }
  if (truncation > THRESHOLDS.truncation) {
    misses.push(
      `truncation on the longest fixture: ${longest.actual} of ${longest.expected} promotions`,
    );
  }
  return misses;
}
