/**
 * pnpm verify          every phase marked `done` in docs/05-execution-plan.md, in order
 * pnpm verify:sNN      one phase's acceptance, whatever its status, including live-only steps
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { phasesToVerify, readPlan } from './plan.ts';
import { allPassed, formatSummary, runPhases } from './run.ts';
import type { Step } from './steps.ts';
import { PHASE_STEPS } from './steps.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

function runStep(step: Step): boolean {
  const [cmd, ...args] = step.command;
  console.log(`\n▶ ${step.label}: ${step.command.join(' ')}`);
  const result = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
  return result.status === 0;
}

const plan = readPlan();
const requested = process.argv[2];

let phases;
if (requested === undefined) {
  phases = phasesToVerify(plan);
  if (phases.length === 0) {
    console.log(
      'verify summary\n  no phase is marked done yet - nothing to verify\n  result: PASS',
    );
    process.exit(0);
  }
} else {
  const phase = plan.find((p) => p.id.toLowerCase() === requested.toLowerCase());
  if (phase === undefined) {
    console.error(`Unknown phase "${requested}". Known: ${plan.map((p) => p.id).join(', ')}`);
    process.exit(2);
  }
  phases = [phase];
}

console.log(`Verifying: ${phases.map((p) => p.id).join(', ')}`);
// A single phase runs its live-network steps too; the full regression stays offline.
const results = runPhases(phases, (id) => PHASE_STEPS[id], runStep, {
  includeLive: requested !== undefined,
});
console.log(`\n${formatSummary(results)}`);
process.exit(allPassed(results) ? 0 : 1);
