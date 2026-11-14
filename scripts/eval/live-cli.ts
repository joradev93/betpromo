/**
 * Live parser runs — they call the Claude API and cost money (S03 design D6, D10).
 *
 *   pnpm parse:sample [--kind full|sports|casino] [--with-longest] [--effort low|medium|high] [--model opus|sonnet] [--only id,id]
 *       development sample: three item pages per site (one promotion each), immediate answers
 *   pnpm parse:corpus [--effort low|medium|high] [--model opus|sonnet]
 *       acceptance: every fixture (page and endpoint) through the Message Batches API (half price)
 *
 * Needs ANTHROPIC_API_KEY (read from the git-ignored .env). Refuses to start once the phase
 * spend has reached the budget.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ModelKey } from '@betpromo/domain';
import { MODELS, PARSER_MODEL } from '@betpromo/domain';
import type { Effort } from '@betpromo/parser';
import { anthropicBatchRunner, anthropicClient, batchingClient } from '@betpromo/parser';
import type { Fixture } from './fixtures.ts';
import { loadFixtures } from './fixtures.ts';
import { runFixtures } from './live.ts';
import type { RunKind } from './recording.ts';
import { RUNS_ROOT } from './recording.ts';
import { LONGEST_ID, SAMPLE_IDS } from './sample.ts';
import { BUDGET_USD, addSpend, spentUsd } from './spend.ts';
import { PROFILES, filterExpected } from './subset.ts';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

const ENV = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(ENV)) process.loadEnvFile(ENV);
if ((process.env['ANTHROPIC_API_KEY'] ?? '') === '') {
  console.error('ANTHROPIC_API_KEY is not set. Put it in .env (see .env.example).');
  process.exit(2);
}

const spent = spentUsd(RUNS_ROOT);
if (spent >= BUDGET_USD) {
  console.error(`S03 budget reached: $${spent.toFixed(2)} of $${BUDGET_USD}. Ask the owner first.`);
  process.exit(3);
}

const mode = process.argv[2];
const effort = (arg('effort') ?? 'medium') as Effort;
const modelKey = arg('model') as ModelKey | undefined;
if (modelKey !== undefined && !(modelKey in MODELS)) {
  console.error(`unknown model ${modelKey}; use one of ${Object.keys(MODELS).join(', ')}`);
  process.exit(2);
}
const model = modelKey === undefined ? PARSER_MODEL : MODELS[modelKey];
const { fixtures, problems } = loadFixtures();
if (problems.length > 0) {
  console.error(`fixture problems: ${problems.map((p) => p.id).join(', ')}`);
  process.exit(1);
}
const byId = new Map(fixtures.map((f) => [f.id, f] as const));

let chosen: Fixture[];
let kind: RunKind = 'full';
let batch = false;
if (mode === 'sample') {
  kind = (arg('kind') ?? 'full') as RunKind;
  const ids: string[] = arg('only')?.split(',') ?? [...SAMPLE_IDS];
  if (process.argv.includes('--with-longest')) ids.push(LONGEST_ID);
  chosen = ids.map((id) => {
    const f = byId.get(id);
    if (f === undefined) throw new Error(`unknown fixture ${id}`);
    return f;
  });
  if (kind !== 'full') {
    const verticals = PROFILES[kind].verticals;
    chosen = chosen.filter((f) => filterExpected(f.expected.promotions, verticals).length > 0);
  }
} else if (mode === 'corpus') {
  chosen = fixtures;
  batch = true;
} else {
  console.error('usage: tsx scripts/eval/live-cli.ts sample|corpus [options]');
  process.exit(2);
}

const set = mode === 'corpus' ? 'acceptance' : 'sample';
console.log(
  `${set} run, ${model}, kind ${kind}, effort ${effort}, ${chosen.length} fixtures${batch ? ', Message Batches' : ''}; spent so far $${spent.toFixed(2)} of $${BUDGET_USD}`,
);

const client = batch
  ? batchingClient(
      anthropicBatchRunner({
        effort,
        model,
        pollMs: 30_000,
        onPoll: (status) => {
          console.log(`  batch ${status}`);
        },
      }),
    )
  : anthropicClient({ effort, model });

const { totalCostUsd } = await runFixtures(chosen, {
  client,
  root: RUNS_ROOT,
  set,
  runKind: kind,
  effort,
  batch,
  model,
  onFixture: (id, rec) => {
    const report = rec.report as { repairs: number; dropped: unknown[]; failed?: string };
    const failed = report.failed === undefined ? '' : `, FAILED: ${report.failed}`;
    console.log(
      `  ${id}: ${rec.promotions.length} promotions, ${report.repairs} repairs, ${report.dropped.length} dropped${failed}, $${rec.costUsd.toFixed(4)}`,
    );
  },
});
addSpend(RUNS_ROOT, { run: `${set} ${kind} ${effort} ${model}`, usd: totalCostUsd });
console.log(
  `run cost $${totalCostUsd.toFixed(4)}; phase total $${(spent + totalCostUsd).toFixed(4)} of $${BUDGET_USD}`,
);
