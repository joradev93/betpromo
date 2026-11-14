/**
 * Offline scorecard over recorded parser runs (S03 design 4.7). Never calls a model.
 *
 *   pnpm eval:corpus [--set acceptance|sample] [--subset] [fixtures-dir]
 *       prints the scorecard: page fixtures and endpoint fixtures in separate sections (D9),
 *       recording status (fresh / stale / missing), recorded cost, and with --subset the
 *       active-subset comparison (D7, on the sample)
 *   pnpm eval:gate
 *       the same for the acceptance set; exits 1 if a frozen threshold is missed or a page
 *       recording is missing or stale
 *
 * A fixture without a recording is scored as an empty answer (the stub), so the scorecard runs
 * end to end before any live run. eval:corpus exits 0 whenever it measured, whatever the score.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { instructionsHash } from '@betpromo/parser';
import type { Fixture } from './fixtures.ts';
import { loadFixtures } from './fixtures.ts';
import { inputHashFor, typesFor } from './live.ts';
import type { Recording, RecordingSet } from './recording.ts';
import { RUNS_ROOT, isStale, readRecording } from './recording.ts';
import { formatScorecard } from './report.ts';
import { LONGEST_ID, SAMPLE_IDS } from './sample.ts';
import type { FixtureScore } from './score.ts';
import { combine, scoreParserOutput } from './score.ts';
import { PROFILES, filterExpected } from './subset.ts';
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

const fullHash = instructionsHash(typesFor('full'));
type Status = 'fresh' | 'stale' | 'missing';
const status = new Map<string, Status>();
const recordings = new Map<string, Recording>();
for (const f of fixtures) {
  const rec = readRecording(RUNS_ROOT, set, 'full', f.id);
  if (rec === undefined) status.set(f.id, 'missing');
  else {
    recordings.set(f.id, rec);
    status.set(f.id, isStale(rec, fullHash, inputHashFor(f)) ? 'stale' : 'fresh');
  }
}

const scoreOf = (f: Fixture): FixtureScore =>
  scoreParserOutput(f.expected.promotions, recordings.get(f.id)?.promotions ?? [], f.id);

// The sample set covers a few fixtures only: score those, not the rest as empty answers.
const scored = set === 'sample' ? fixtures.filter((f) => recordings.has(f.id)) : fixtures;
const pages = scored.filter((f) => f.source === 'page');
const endpoints = scored.filter((f) => f.source === 'endpoint');
const pageScores = pages.map((f) => [f.id, scoreOf(f)] as const);

console.log(`recording set: ${set}`);
console.log(formatScorecard(pageScores, problems));
if (endpoints.length > 0) {
  console.log('\n=== endpoint fixtures (separate section, no threshold — D9) ===\n');
  console.log(
    formatScorecard(
      endpoints.map((f) => [f.id, scoreOf(f)] as const),
      [],
    ),
  );
}

const byStatus = (s: Status) => fixtures.filter((f) => status.get(f.id) === s).map((f) => f.id);
const cost = [...recordings.values()].reduce((sum, r) => sum + r.costUsd, 0);
console.log('\nrecordings');
console.log(
  `  fresh ${byStatus('fresh').length}, stale ${byStatus('stale').length}, missing ${byStatus('missing').length}`,
);
for (const id of byStatus('stale'))
  console.log(`  stale: ${id} (re-run: instructions or page changed)`);
console.log(`  recorded cost $${cost.toFixed(4)}`);

if (process.argv.includes('--subset')) {
  const parsed = (list: readonly unknown[]): ParsedPromotion[] =>
    list.flatMap((p) => {
      try {
        const { verticals: _v, ...input } = p as ParsedPromotion;
        void _v;
        return [parsePromotion(input)];
      } catch {
        return [];
      }
    });
  console.log('\nactive-subset comparison (sample set; a finding, not a gate — D7)');
  for (const kind of ['sports', 'casino'] as const) {
    const verticals = PROFILES[kind].verticals;
    const full: FixtureScore[] = [];
    const subset: FixtureScore[] = [];
    for (const id of SAMPLE_IDS) {
      const f = fixtures.find((x) => x.id === id);
      const recFull = readRecording(RUNS_ROOT, 'sample', 'full', id);
      const recSub = readRecording(RUNS_ROOT, 'sample', kind, id);
      if (f === undefined || recFull === undefined || recSub === undefined) continue;
      const expected = filterExpected(f.expected.promotions, verticals);
      full.push(
        scoreParserOutput(expected, filterExpected(parsed(recFull.promotions), verticals), id),
      );
      subset.push(
        scoreParserOutput(expected, filterExpected(parsed(recSub.promotions), verticals), id),
      );
    }
    const typeAcc = (s: FixtureScore) =>
      s.componentsExpected === 0
        ? '—'
        : `${((100 * s.typesCorrect) / s.componentsExpected).toFixed(1)}%`;
    const a = combine(full);
    const b = combine(subset);
    console.log(
      `  ${kind}: ${full.length} fixtures, type accuracy full 43 ${typeAcc(a)} vs subset ${typeAcc(b)} (${a.componentsExpected} components)`,
    );
  }
}

if (gateMode) {
  const longest = fixtures.find((f) => f.id === LONGEST_ID);
  const misses = checkThresholds(combine(pageScores.map(([, s]) => s)), {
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
