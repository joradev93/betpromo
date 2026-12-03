/**
 * The scan screen's learning logic (S10d spec §5.3, S10f spec §6.2), pure and client-safe: the
 * extension's log as steps, how a learning run ends, and which sites a manual scan still has to
 * learn. No database access and no runtime import from `@/data/` or the worker.
 */
import type { RunState } from '../../../../../extension/src/messages.ts';
import type { ItemKey, RunRow, StepRow } from '../../../../../worker/src/manual/store.ts';
import { LOST_RUN, failureText, ledTo } from './copy.ts';

/**
 * `failed`: the step did not work, with its reason. `partial`: it ended with only part of the work
 * (a scan that could not read everything) — never drawn as done.
 */
export type StepState = 'done' | 'in_progress' | 'waiting' | 'skipped' | 'failed' | 'partial';

export interface CaptureStep {
  readonly state: StepState;
  readonly text: string;
  /**
   * A promotion page not read: the full run and the page a "Read again" button reads (owner
   * request 2026-12-03). `disabled` while a run is active: one run at a time.
   */
  readonly readAgain?: ReadAgainTarget;
}

export interface ReadAgainTarget {
  readonly run: number;
  readonly itemKey: string;
  readonly index: number;
  readonly name?: string;
  readonly disabled: boolean;
}

/** A learning run started (or resumed) on this page, with the extension's latest answer. */
export interface LiveLearning {
  readonly runId: string;
  readonly state: RunState;
}

export type ExtensionState = 'connected' | 'missing' | 'not_chrome';

/**
 * The extension's lines that state a failure (apps/extension/src/recon/log.ts): a tab it could not
 * read (`tab_failed`, "Could not read the … tab — …") and the last line of a run that found no list
 * (`failed`), which `failureText` words the same way (pinned by steps.unit.test.ts).
 */
const TAB_FAILED = /^Could not read\b/;
const RUN_FAILED: readonly string[] = [
  'no_promotions_found',
  'no_item_links',
  'login_required',
].map(failureText);

/** A log line's own state, when its text says it: skipped, or a failure. */
function lineState(text: string): StepState | undefined {
  if (/^Skipped\b/.test(text)) return 'skipped';
  if (TAB_FAILED.test(text) || RUN_FAILED.includes(text)) return 'failed';
  return undefined;
}

/**
 * The recon log as steps. A "Skipped …" line is a skipped step and a failure line a failed one:
 * each carries its own reason. Any other line is done, or in progress when it is the last line of
 * a site still being learned.
 */
export function reconSteps(log: readonly string[], lastInProgress: boolean): CaptureStep[] {
  return log.map((text, i) => ({
    state: lineState(text) ?? (lastInProgress && i === log.length - 1 ? 'in_progress' : 'done'),
    text,
  }));
}

/**
 * Status answers missing in a row, with the extension answering pings, before a run is taken as
 * lost (the extension restarted and forgot it).
 */
export const LOST_AFTER = 3;

/**
 * One unanswered `recon_status`. A miss counts only while the extension answers pings: a tick
 * without the extension (a short outage, a hung bridge) resets the count, so a run that is still
 * alive is never stored as lost.
 */
export function countMiss(
  previous: number | undefined,
  connected: boolean,
): { readonly misses: number; readonly lost: boolean } {
  if (!connected) return { misses: 0, lost: false };
  const misses = previous === undefined ? 1 : previous + 1;
  return { misses, lost: misses >= LOST_AFTER };
}

const bareDomain = (domain: string): string => domain.toLowerCase().replace(/^www\./, '');

/**
 * The live entry after the extension's answer about a running run. `lost` is a run the extension
 * no longer answers for while it is connected (it restarted and forgot it). Two endings are
 * failures although the extension did not report one, so the site is never retried by itself:
 * - a lost run — restarting it would open the competitor's site again unasked;
 * - a `done` run that learned another domain (the address redirects): the competitor's own domain
 *   would never get a manifest, and the site would be learned again on every visit.
 */
export function settleRun(
  domain: string,
  run: LiveLearning,
  answer: RunState | 'lost',
): LiveLearning {
  if (answer === 'lost') {
    return { runId: run.runId, state: { state: 'failed', log: run.state.log, reason: LOST_RUN } };
  }
  if (answer.state === 'done' && bareDomain(answer.domain) !== bareDomain(domain)) {
    return {
      runId: run.runId,
      state: { state: 'failed', log: answer.log, reason: ledTo(bareDomain(answer.domain)) },
    };
  }
  return { runId: run.runId, state: answer };
}

/**
 * The sites this run still has to learn, in run order: its learn items without a stored
 * `learn_outcome` step and not settled on this page already (the poll shows the outcome a moment
 * later; `settledHere` keeps the page from starting a site twice meanwhile).
 */
export function unsettledLearnItems(
  run: RunRow,
  steps: readonly StepRow[],
  settledHere: ReadonlySet<string>,
): ItemKey[] {
  const settled = new Set<string>(
    steps.filter((s) => s.kind === 'learn_outcome').map((s) => s.itemKey),
  );
  return run.items
    .filter((i) => i.learn && !settled.has(i.key) && !settledHere.has(i.key))
    .map((i) => i.key);
}

/** The most lines one learning report carries, and the longest line (`actions.ts` checks both). */
const MAX_LINES = 200;
const MAX_LINE = 500;

/** The extension's log as one learning report sends it: from the start, each line cut to size. */
export function reportLines(log: readonly string[]): string[] {
  return log.slice(0, MAX_LINES).map((line) => line.slice(0, MAX_LINE));
}
