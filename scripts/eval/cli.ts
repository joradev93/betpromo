/**
 * Offline scorecard over recorded parser runs (S03 design 4.7). Never calls a model.
 *
 *   pnpm eval:corpus [--set acceptance|sample] [fixtures-dir]
 *       prints the item-page scorecard (logic, values, evidence), the list scorecard (promotions
 *       found by name — reported, not gated; list-pages design, 2026-11-15), recording status
 *       (fresh / stale / missing) and recorded cost
 *   pnpm eval:corpus --set agent
 *       the same for the subagent proxy run (agent-cli.ts): no API, not the acceptance
 *   pnpm eval:gate
 *       the same for the acceptance set; exits 1 if a frozen threshold is missed on the item pages,
 *       the longest list page is truncated, or a page recording is missing or stale
 *
 * A fixture without a recording is scored as an empty answer (the stub), so the scorecard runs
 * end to end before any live run. eval:corpus exits 0 whenever it measured, whatever the score.
 */
import { instructionsHash } from '@betpromo/parser';
import type { Fixture } from './fixtures.ts';
import { loadFixtures } from './fixtures.ts';
import { inputHashFor, pageTextOf, verticalsFor } from './live.ts';
import type { Recording, RecordingSet } from './recording.ts';
import { RUNS_ROOT, isStale, readRecording } from './recording.ts';
import { formatListScorecard, formatScorecard } from './report.ts';
import { LONGEST_ID } from './sample.ts';
import type { FixtureScore } from './score.ts';
import { combine, scoreList, scoreParserOutput } from './score.ts';
import { checkThresholds } from './thresholds.ts';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

const gateMode = process.argv.includes('--gate');
const set = (gateMode ? 'acceptance' : (arg('set') ?? 'acceptance')) as RecordingSet;
const dir = process.argv
  .slice(2)
  .find((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--set');
const { fixtures, problems } = loadFixtures(dir);

if (fixtures.length === 0 && problems.length === 0) {
  console.log('0 fixtures — corpus is empty (gate G1)');
  process.exit(0);
}

const fullHash = instructionsHash();
// The MVP scope (owner decision 2026-11-27): the verticals runs parse with and the scorecard measures.
const scope = verticalsFor();
type Status = 'fresh' | 'stale' | 'missing';
const status = new Map<string, Status>();
const recordings = new Map<string, Recording>();
for (const f of fixtures) {
  const rec = readRecording(RUNS_ROOT, set, 'full', f.id);
  if (rec === undefined) status.set(f.id, 'missing');
  else {
    recordings.set(f.id, rec);
    status.set(f.id, isStale(rec, fullHash, inputHashFor(f), scope) ? 'stale' : 'fresh');
  }
}

const output = (f: Fixture): unknown[] => recordings.get(f.id)?.promotions ?? [];

/** ParseReport.notWritten of a recording; recordings made before 2026-11-16 have none. */
function notWrittenOf(rec: Recording | undefined): string[] {
  const report: unknown = rec?.report;
  if (typeof report !== 'object' || report === null || !('notWritten' in report)) return [];
  const list: unknown = report.notWritten;
  return Array.isArray(list) ? list.filter((p): p is string => typeof p === 'string') : [];
}

// The sample set covers a few fixtures only: score those, not the rest as empty answers.
const scored = set === 'sample' ? fixtures.filter((f) => recordings.has(f.id)) : fixtures;
const pages = scored.filter((f) => f.source === 'page');
const itemScores: (readonly [string, FixtureScore])[] = [];
const listScores = [];
for (const f of scored) {
  if (f.expected.page === 'item') {
    itemScores.push([
      f.id,
      scoreParserOutput(f.expected.promotions, output(f), f.id, pageTextOf(f), scope),
    ] as const);
  } else {
    listScores.push([f.id, scoreList(f.expected.promotions, output(f), f.id)] as const);
  }
}

console.log(`recording set: ${set}`);
console.log('=== item pages: logic, values, evidence (gated) ===\n');
const notWritten = new Map(itemScores.map(([id]) => [id, notWrittenOf(recordings.get(id))]));
console.log(formatScorecard(itemScores, problems, notWritten, scope));
if (listScores.length > 0) console.log(`\n${formatListScorecard(listScores)}`);

const byStatus = (s: Status) => fixtures.filter((f) => status.get(f.id) === s).map((f) => f.id);
const cost = [...recordings.values()].reduce((sum, r) => sum + r.costUsd, 0);
console.log('\nrecordings');
console.log(
  `  fresh ${byStatus('fresh').length}, stale ${byStatus('stale').length}, missing ${byStatus('missing').length}`,
);
for (const id of byStatus('stale'))
  console.log(`  stale: ${id} (re-run: instructions, page or active verticals changed)`);
console.log(`  recorded cost $${cost.toFixed(4)}`);

if (gateMode) {
  const longest = fixtures.find((f) => f.id === LONGEST_ID);
  const misses = checkThresholds(combine(itemScores.map(([, s]) => s)), {
    expected: longest?.expected.promotions.length ?? 0,
    actual: recordings.get(LONGEST_ID)?.promotions.length ?? 0,
  });
  const notFresh = pages.filter((f) => status.get(f.id) !== 'fresh').map((f) => f.id);
  if (notFresh.length > 0) misses.push(`page recordings missing or stale: ${notFresh.join(', ')}`);
  console.log('\nS03 gate');
  if (misses.length === 0) console.log('  PASS: every frozen threshold met');
  for (const m of misses) console.log(`  MISS: ${m}`);
  process.exit(misses.length === 0 ? 0 : 1);
}
