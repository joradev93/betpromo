/**
 * pnpm eval:corpus [fixtures-dir] — runs the parser over every fixture and prints the
 * accuracy scorecard. The directory defaults to fixtures/.
 *
 * Exits 0 whenever it measured, whatever the score: thresholds are enforced by the phase
 * acceptance tests, not here. Exits 1 only if loading or scoring crashes.
 */
import { stubParser } from '@betpromo/parser';
import { loadFixtures } from './fixtures.ts';
import { formatScorecard } from './report.ts';
import type { FixtureScore } from './score.ts';
import { scoreParserOutput } from './score.ts';

const { fixtures, problems } = loadFixtures(process.argv[2]);

if (fixtures.length === 0 && problems.length === 0) {
  console.log('0 fixtures — corpus is empty (gate G1)');
  process.exit(0);
}

const perFixture: [string, FixtureScore][] = [];
for (const f of fixtures) {
  const actual = await stubParser({ html: f.html, url: f.meta.url });
  perFixture.push([f.id, scoreParserOutput(f.expected.promotions, actual, f.id)]);
}

console.log(formatScorecard(perFixture, problems));
