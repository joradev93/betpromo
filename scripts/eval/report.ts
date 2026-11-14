import { LOGIC_QUESTION_NAMES } from '@betpromo/domain';
import type { FixtureProblem } from './fixtures.ts';
import type { FixtureScore } from './score.ts';
import { combine } from './score.ts';

/** A ratio as "n/d  p%". With nothing to measure it is an em-dash, never 0% (CLAUDE.md rule 6). */
function ratio(n: number, d: number): string {
  const pct = d === 0 ? '—' : `${((100 * n) / d).toFixed(1)}%`;
  return `${n}/${d}`.padEnd(10) + pct;
}

function block(s: FixtureScore, indent: string): string[] {
  return [
    `${indent}field accuracy    ${ratio(s.fieldsCorrect, s.fieldsExpected)}`,
    `${indent}row accuracy      ${ratio(s.rowsCorrect, s.componentsExpected)}`,
    `${indent}raw_text coverage ${ratio(s.rawTextPresent, s.promotionsMatched)}`,
    `${indent}promotions        matched ${s.promotionsMatched}/${s.promotionsExpected}, missing ${s.promotionsMissing}, extra ${s.promotionsExtra}`,
    `${indent}evidence          ${ratio(s.evidenceTraced, s.evidenceTotal)}`,
    `${indent}invented fields   ${s.invented.length}`,
    `${indent}invalid parser output ${s.outputsInvalid.length}`,
  ];
}

export function formatScorecard(
  perFixture: readonly (readonly [string, FixtureScore])[],
  problems: readonly FixtureProblem[],
): string {
  const lines: string[] = ['corpus scorecard', ''];

  for (const [id, s] of perFixture) {
    lines.push(id, ...block(s, '  '), '');
  }

  const total = combine(perFixture.map(([, s]) => s));
  lines.push(`total (${perFixture.length} fixtures)`, ...block(total, '  '));
  lines.push('  answers (reported, not gated)');
  for (const q of LOGIC_QUESTION_NAMES) {
    lines.push(`    ${q.padEnd(14)} ${ratio(total.answersCorrect[q], total.answersExpected[q])}`);
  }
  lines.push('');

  lines.push('row confusion (expected row -> actual row: count)');
  const rows = [...total.confusion.entries()].sort(([a], [b]) => a.localeCompare(b));
  if (rows.length === 0) lines.push('  —');
  for (const [expected, cells] of rows) {
    for (const [actual, count] of [...cells.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      lines.push(`  ${expected.padEnd(24)} -> ${actual.padEnd(24)} ${count}`);
    }
  }
  lines.push('');

  lines.push('invented fields (stated by the parser, absent from expected.json)');
  if (total.invented.length === 0) lines.push('  —');
  for (const path of total.invented) lines.push(`  ${path}`);
  lines.push('');

  lines.push('invalid parser output (failed the domain schema, not scored)');
  if (total.outputsInvalid.length === 0) lines.push('  —');
  for (const entry of total.outputsInvalid) lines.push(`  ${entry}`);
  lines.push('');

  lines.push(`fixture problems (${problems.length})`);
  if (problems.length === 0) lines.push('  —');
  for (const p of problems) lines.push(`  ${p.id}: ${p.reason.replace(/\n/g, '\n    ')}`);

  return lines.join('\n');
}
