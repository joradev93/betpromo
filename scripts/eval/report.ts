import type { Vertical } from '@betpromo/domain';
import { LOGIC_QUESTION_NAMES, VERTICALS } from '@betpromo/domain';
import type { FixtureProblem } from './fixtures.ts';
import type { FixtureScore, ListScore } from './score.ts';
import { combine, combineLists } from './score.ts';

/** A ratio as "n/d  p%". With nothing to measure it is an em-dash, never 0% (CLAUDE.md rule 6). */
function ratio(n: number, d: number): string {
  const pct = d === 0 ? '—' : `${((100 * n) / d).toFixed(1)}%`;
  // A table field earns part of a field (score.ts), so a sum can have a fraction.
  const count = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return `${count}/${d}`.padEnd(10) + pct;
}

function block(s: FixtureScore, indent: string, notWritten: number): string[] {
  return [
    `${indent}field accuracy    ${ratio(s.fieldsCorrect, s.fieldsExpected)}`,
    `${indent}row accuracy      ${ratio(s.rowsCorrect, s.componentsExpected)}`,
    `${indent}raw_text coverage ${ratio(s.rawTextPresent, s.promotionsMatched)}`,
    `${indent}promotions        matched ${s.promotionsMatched}/${s.promotionsExpected}, missing ${s.promotionsMissing}, extra ${s.promotionsExtra}`,
    `${indent}evidence          ${ratio(s.evidenceTraced, s.evidenceTotal)}`,
    `${indent}invented fields   ${s.invented.length}`,
    `${indent}not written by rule  ${notWritten}`,
    `${indent}invalid parser output ${s.outputsInvalid.length}`,
  ];
}

/** Every expected component is outside the scope: the fixture is in the corpus, not measured. */
const outside = (s: FixtureScore): boolean => s.componentsExpected === 0 && s.outOfScope.length > 0;

/**
 * What the scope measures and what it leaves out (owner decision 2026-11-27): the fixtures and
 * components outside it stay in the corpus with their ground truth, and are counted here.
 */
function scopeSection(
  perFixture: readonly (readonly [string, FixtureScore])[],
  total: FixtureScore,
  scope: ReadonlySet<Vertical>,
): string[] {
  const measured = perFixture.filter(([, s]) => s.componentsExpected > 0).length;
  const byVertical = VERTICALS.map((v) => [v, total.outOfScope.filter((o) => o === v).length])
    .filter(([, n]) => n !== 0)
    .map(([v, n]) => `${v} ${n}`);
  const out = perFixture.filter(([, s]) => outside(s)).map(([id]) => id);
  const none = perFixture.filter(([, s]) => s.componentsExpected === 0 && !outside(s)).length;
  return [
    `scope: verticals ${[...scope].join(', ')} (MVP, owner decision 2026-11-27)`,
    `  measured          ${total.componentsExpected} components on ${measured} of ${perFixture.length} fixtures`,
    `  not measured      ${total.outOfScope.length} components` +
      (byVertical.length === 0 ? '' : ` (${byVertical.join(', ')})`),
    `  fixtures outside  ${out.length}${out.length === 0 ? '' : `: ${out.join(', ')}`}`,
    `  fixtures with no promotion  ${none}`,
    `  parser components outside the scope, not scored  ${total.outputOutOfScope}`,
    '',
  ];
}

/**
 * `notWritten`: per fixture, the never-written fields the gate dropped (ParseReport.notWritten,
 * owner decision 2026-11-16). Reported, not gated (docs/05-execution-plan.md): "invented 0" does
 * not mean the model wrote nothing extra. `scope`: the verticals measured (scoreParserOutput); the
 * scorecard then says what is measured and what is outside the scope.
 */
export function formatScorecard(
  perFixture: readonly (readonly [string, FixtureScore])[],
  problems: readonly FixtureProblem[],
  notWritten: ReadonlyMap<string, readonly string[]> = new Map(),
  scope?: ReadonlySet<Vertical>,
): string {
  const lines: string[] = ['corpus scorecard', ''];
  const total = combine(perFixture.map(([, s]) => s));
  if (scope !== undefined) lines.push(...scopeSection(perFixture, total, scope));
  const dropped = perFixture.flatMap(([id]) =>
    (notWritten.get(id) ?? []).map((path) => `${id}: ${path}`),
  );

  for (const [id, s] of perFixture) {
    const label = scope !== undefined && outside(s) ? `${id}  (outside the scope)` : id;
    lines.push(label, ...block(s, '  ', notWritten.get(id)?.length ?? 0), '');
  }

  lines.push(`total (${perFixture.length} fixtures)`, ...block(total, '  ', dropped.length));
  lines.push(
    '  rows (reported, not gated)',
    `    classified     ${ratio(total.classifiedCorrect, total.classifiedExpected)}`,
    `    unclassified   ${ratio(total.unclassifiedCorrect, total.unclassifiedExpected)}`,
  );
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

  lines.push('not written by rule (dropped by the gate; reported, not gated)');
  if (dropped.length === 0) lines.push('  —');
  for (const entry of dropped) lines.push(`  ${entry}`);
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

function listBlock(s: ListScore, indent: string): string[] {
  return [
    `${indent}found             ${ratio(s.found, s.expected)}`,
    `${indent}missing ${s.missing.length}, extra ${s.extra}, invalid ${s.invalid.length}`,
  ];
}

/**
 * List pages and list endpoints only find promotions: they are scored by name, reported and not
 * gated (list-pages design, 2026-11-15). Logic is scored on item pages only.
 */
export function formatListScorecard(perFixture: readonly (readonly [string, ListScore])[]): string {
  const lines: string[] = ['list pages — promotions found (reported, not gated)', ''];
  for (const [id, s] of perFixture) lines.push(id, ...listBlock(s, '  '), '');
  const total = combineLists(perFixture.map(([, s]) => s));
  lines.push(`total (${perFixture.length} list fixtures)`, ...listBlock(total, '  '));
  for (const m of total.missing) lines.push(`  missing: ${m}`);
  for (const e of total.extraNames) lines.push(`  extra: ${e}`);
  return lines.join('\n');
}
