/**
 * The S03 thresholds (gates G7 and G10, confirmed by the owner on 2026-11-14). Frozen: a test asserts they
 * equal the ratified rows of docs/05-execution-plan.md, so they cannot drift (AGENTS.md rule 2).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FixtureScore } from './score.ts';

export const THRESHOLDS = {
  row: 0.95,
  field: 0.9,
  rawText: 1,
  evidence: 1,
  invented: 0,
  truncation: 0,
} as const;

const PLAN = fileURLToPath(new URL('../../docs/05-execution-plan.md', import.meta.url));

/** Reads the confirmed S03 rows from the execution plan's threshold table. */
export function ratifiedS03Thresholds(): typeof THRESHOLDS {
  const rows = readFileSync(PLAN, 'utf8')
    .split('\n')
    .filter((l) => /^\|\s*S03b?\s*\|/.test(l) && l.includes('☑') && !l.includes('superseded'));
  const num = (pattern: RegExp): number => {
    const row = rows.find((r) => pattern.test(r));
    const value = row === undefined ? undefined : /[≥=]\s*(\d+)(%?)/.exec(row);
    if (value === undefined || value === null)
      throw new Error(`no confirmed S03 row for ${String(pattern)}`);
    return value[2] === '%' ? Number(value[1]) / 100 : Number(value[1]);
  };
  return {
    row: num(/row accuracy/),
    field: num(/field-level accuracy/),
    rawText: num(/raw_text` coverage/),
    evidence: num(/evidence traceability/),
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
  const row = share(s.rowsCorrect, s.componentsExpected);
  const evidence = s.evidenceTotal === 0 ? 1 : s.evidenceTraced / s.evidenceTotal;
  const raw = share(s.rawTextPresent, s.promotionsMatched);
  const truncation = Math.max(0, longest.expected - longest.actual);
  if (field < THRESHOLDS.field)
    misses.push(`field accuracy ${pct(field)} < ${pct(THRESHOLDS.field)}`);
  if (row < THRESHOLDS.row) misses.push(`row accuracy ${pct(row)} < ${pct(THRESHOLDS.row)}`);
  if (evidence < THRESHOLDS.evidence) {
    misses.push(`evidence traceability ${pct(evidence)} < ${pct(THRESHOLDS.evidence)}`);
  }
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
