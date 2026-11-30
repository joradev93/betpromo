/**
 * The capture screen's step logic (S10d spec §5.3), pure and client-safe: what each competitor and
 * own source shows, which site is learned next, and how a learning run ends. No database access
 * and no runtime import from `@/data/` — the loader (`@/data/capture.ts`) is server-only.
 */
import type { CaptureCompetitor, CaptureSource } from '@/data/capture.ts';
import type { RunState } from '../../../../../extension/src/messages.ts';
import {
  ALREADY_LEARNED,
  LEARNED,
  LOST_RUN,
  NEEDS_CHROME,
  NEEDS_EXTENSION,
  NOT_STARTED_STOPPED,
  NO_URL,
  NO_WEBSITE,
  READING_NOT_RUN,
  SCAN_NOT_RUN,
  STARTING,
  WAITING_TURN,
  YOUR_WEBSITE,
  failureText,
  ledTo,
  notLearned,
  scanDone,
} from './copy.ts';

/** `failed`: a learning run that ended without learning the site; it waits for "Try again". */
export type StepState = 'done' | 'in_progress' | 'waiting' | 'skipped' | 'failed';

export interface CaptureStep {
  readonly state: StepState;
  readonly text: string;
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
 * a running run.
 */
function logSteps(log: readonly string[], lastInProgress: boolean): CaptureStep[] {
  return log.map((text, i) => ({
    state: lineState(text) ?? (lastInProgress && i === log.length - 1 ? 'in_progress' : 'done'),
    text,
  }));
}

function learningSteps(
  c: CaptureCompetitor,
  live: LiveLearning | undefined,
  extension: ExtensionState,
  stopped: boolean,
): CaptureStep[] {
  if (live !== undefined) {
    const { state } = live;
    if (state.state === 'running') {
      return state.log.length === 0
        ? [{ state: 'in_progress', text: STARTING }]
        : logSteps(state.log, true);
    }
    if (state.state === 'done') {
      return [...logSteps(state.log, false), { state: 'done', text: LEARNED }];
    }
    // The extension's last line often states the reason itself: the "Not learned" line says it.
    const reason = failureText(state.reason);
    const log = state.log.at(-1) === reason ? state.log.slice(0, -1) : state.log;
    return [...logSteps(log, false), { state: 'failed', text: notLearned(reason) }];
  }
  if (c.learned) return [{ state: 'done', text: ALREADY_LEARNED }];
  if (c.url === undefined) return [{ state: 'waiting', text: NO_URL }];
  if (c.lastFailure !== undefined) return [{ state: 'failed', text: notLearned(c.lastFailure) }];
  if (extension === 'missing') return [{ state: 'waiting', text: NEEDS_EXTENSION }];
  if (extension === 'not_chrome') return [{ state: 'waiting', text: NEEDS_CHROME }];
  return [{ state: 'waiting', text: stopped ? NOT_STARTED_STOPPED : WAITING_TURN }];
}

/**
 * One competitor's steps (spec §5.3): how its site is learned, then the server scan. The server
 * scan waits until a `scan_runs` row exists — S10d never starts one (owner decision O3).
 * `stopped` is the page's Stop control: a site that will not be started says so.
 */
export function captureSteps(
  c: CaptureCompetitor,
  live: LiveLearning | undefined,
  extension: ExtensionState,
  stopped = false,
): CaptureStep[] {
  return [
    ...learningSteps(c, live, extension, stopped),
    c.scan === undefined
      ? { state: 'waiting', text: SCAN_NOT_RUN }
      : { state: 'done', text: scanDone(c.scan.promotions) },
  ];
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

/** Learning would start for this competitor if the extension were connected. */
export function needsExtension(c: CaptureCompetitor, live: LiveLearning | undefined): boolean {
  return !c.learned && c.url !== undefined && c.lastFailure === undefined && live === undefined;
}

/**
 * The competitor (by id) to learn next: the first one not learned, with a stored page address, no
 * stored failure and no run on this page. One site at a time: undefined while a run is in
 * progress or when none is left. A failed site is never retried by itself. When stopped, only a
 * site in `retried` (the operator pressed "Try again" on it) is started.
 */
export function nextToLearn(
  competitors: readonly CaptureCompetitor[],
  live: Readonly<Record<string, LiveLearning>>,
  stopped: boolean,
  retried: ReadonlySet<string> = new Set(),
): string | undefined {
  if (Object.values(live).some((l) => l.state.state === 'running')) return undefined;
  return competitors.find((c) => (!stopped || retried.has(c.id)) && needsExtension(c, live[c.id]))
    ?.id;
}

export interface SourceLine {
  readonly id: string;
  readonly label: string;
  /** The website's address, under its label. */
  readonly detail?: string;
  readonly step: CaptureStep;
}

/**
 * The own-sources block: the website (or skipped when none was given) and each uploaded file,
 * all waiting — reading own promotions needs the model, which S10d never calls (owner decision O4).
 */
export function sourceSteps(sources: readonly CaptureSource[], hasWebsite: boolean): SourceLine[] {
  const waiting: CaptureStep = { state: 'waiting', text: READING_NOT_RUN };
  const lines: SourceLine[] = hasWebsite
    ? []
    : [{ id: 'website', label: YOUR_WEBSITE, step: { state: 'skipped', text: NO_WEBSITE } }];
  for (const s of sources) {
    lines.push(
      s.kind === 'website'
        ? { id: s.id, label: YOUR_WEBSITE, detail: s.name, step: waiting }
        : { id: s.id, label: s.name, step: waiting },
    );
  }
  return lines;
}
