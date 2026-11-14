import type { Phase } from './plan.ts';
import type { Step } from './steps.ts';

export type StepRunner = (step: Step) => boolean;

export type PhaseResult =
  | { readonly phase: Phase; readonly outcome: 'pass' }
  | { readonly phase: Phase; readonly outcome: 'fail'; readonly reason: string }
  | { readonly phase: Phase; readonly outcome: 'not run' };

/**
 * Runs phases in order. Stops at the first failing phase; later phases are reported
 * as "not run", never as passed. Live-only steps run only with `includeLive`.
 */
export function runPhases(
  phases: readonly Phase[],
  stepsFor: (id: string) => readonly Step[] | undefined,
  runStep: StepRunner,
  options: { readonly includeLive?: boolean } = {},
): PhaseResult[] {
  const results: PhaseResult[] = [];
  let failed = false;

  for (const phase of phases) {
    if (failed) {
      results.push({ phase, outcome: 'not run' });
      continue;
    }

    const steps = stepsFor(phase.id)?.filter(
      (s) => options.includeLive === true || s.liveOnly !== true,
    );
    if (steps === undefined || steps.length === 0) {
      results.push({
        phase,
        outcome: 'fail',
        reason: 'no acceptance steps defined - this phase has not been built',
      });
      failed = true;
      continue;
    }

    const failedStep = steps.find((step) => !runStep(step));
    if (failedStep === undefined) {
      results.push({ phase, outcome: 'pass' });
    } else {
      results.push({ phase, outcome: 'fail', reason: `step failed: ${failedStep.label}` });
      failed = true;
    }
  }

  return results;
}

export function formatSummary(results: readonly PhaseResult[]): string {
  const idWidth = Math.max(5, ...results.map((r) => r.phase.id.length));
  const lines = results.map((r) => {
    const label = r.outcome === 'pass' ? 'PASS' : r.outcome === 'fail' ? 'FAIL' : 'NOT RUN';
    const detail = r.outcome === 'fail' ? `  (${r.reason})` : '';
    return `  ${r.phase.id.padEnd(idWidth)}  ${label.padEnd(7)}  ${r.phase.name}${detail}`;
  });
  const passed = results.every((r) => r.outcome === 'pass');
  return ['verify summary', ...lines, `  result: ${passed ? 'PASS' : 'FAIL'}`].join('\n');
}

export function allPassed(results: readonly PhaseResult[]): boolean {
  return results.every((r) => r.outcome === 'pass');
}
