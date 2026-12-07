/**
 * Every string of the scan screen `/scan` (S10d spec §5.3, §7; S10f spec §6, §8). The
 * forbidden-claims test and the machinery check (`LOG_FORBIDDEN`, money amounts aside) read this
 * file. No line promises a time: nothing runs by itself, a scan starts only on the operator's
 * click (owner decision M1). Step data holds codes and numbers; every code is turned into words
 * here, and an unknown code gets a generic line, never the code itself.
 */
import type { ScanLimits } from '../../../../../worker/src/manual/limits.ts';
import { COMPLIANCE_REVIEW } from '../../../lib/features.ts';
import type { StepState } from './steps.ts';

export {
  CHROME_WEB_STORE,
  DOWNLOAD_EXTENSION,
  GUIDE_STEPS,
} from '../../(onboarding)/onboarding/copy.ts';

export const COMPETITORS_HEADING = 'Competitors';
/** The header link to the sources screen `/scan/sources`. */
export const SOURCES_LINK = 'See every source';

/**
 * The dashboard's way back to this screen, shown while a competitor site is not learned yet
 * (owner decision, S10d final review).
 */
export const FINISH_SETUP = 'Finish setting up your scan';
export const unlearnedLine = (count: number): string =>
  `${String(count)} competitor ${count === 1 ? 'site is' : 'sites are'} not learned yet.`;

// One site's learning steps (S10d lines the S10f log reuses).
export const ALREADY_LEARNED = 'Already learned — BetPromoAI knows how to read this site';
export const LEARNED = 'Learned';
export const WAITING_TURN = 'Waiting for its turn — one site is learned at a time';
export const notLearned = (reason: string): string => `Not learned — ${reason}`;

/** Screen-reader names of the step states; the icon carries the same meaning visually. */
export const STEP_STATE_LABEL: Readonly<Record<StepState, string>> = {
  done: 'Done',
  in_progress: 'In progress',
  waiting: 'Waiting',
  skipped: 'Skipped',
  failed: 'Failed',
  partial: 'Partly done',
};

/**
 * Reasons the page itself reports, besides the extension's codes: a run the extension lost track
 * of, and a run that learned another domain than the competitor's. They are codes, not text:
 * `failureText` turns them into words.
 */
export const LOST_RUN = 'lost_run';
const LED_TO = 'led_to:';
export const ledTo = (domain: string): string => `${LED_TO}${domain}`;
const DOMAIN = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

/**
 * The reason a learning run stopped, in plain words. The extension reports codes
 * (`no_promotions_found`, `no_tab`, `timed out while: …`); the operator never sees them. Only
 * these templates are ever stored: the server action maps the reason it receives through here.
 */
export function failureText(reason: string): string {
  if (reason === 'no_promotions_found') return 'Found no promotions on this page';
  if (reason === 'no_item_links') return 'Found promotions, but not the way to their own pages';
  if (reason === 'login_required') return 'This page shows promotions only after signing in';
  if (reason === 'no_tab') return 'The extension could not open the page';
  if (reason.startsWith('timed out')) return 'The site took too long to answer';
  if (reason === 'The extension did not answer') return 'The extension did not answer';
  if (reason === LOST_RUN) return 'The extension lost track of this run.';
  if (reason.startsWith(LED_TO)) {
    const domain = reason.slice(LED_TO.length);
    if (DOMAIN.test(domain) && domain.length <= 253) {
      return `This address leads to ${domain}. Add that site as the competitor instead.`;
    }
  }
  return 'The extension could not finish reading this site';
}

// Stop
export const STOP = 'Stop';

// The extension-required block (screen 9)
export const blockedTitle = (domain: string): string => `${domain} needs the browser extension`;
/** One or more sites a scan would learn: "a.com needs …", "a.com and b.com need …". */
export function blockedSites(labels: readonly string[]): string {
  if (labels.length <= 1) return blockedTitle(labels.join(''));
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1) ?? ''} need the browser extension`;
}
export const BLOCKED_WHY =
  'This site is learned in your own browser, so it can only be read with the extension installed.';
export const BLOCKED_NOT_CHROME =
  'The extension works in Google Chrome only. Open this page in Chrome to learn this site.';

// Own sources
export const YOUR_WEBSITE = 'Your website';

// Empty state
export const EMPTY_TITLE = 'Nothing to scan yet';
export const EMPTY_SUB = 'This project has no competitors and no sources of your own.';

// ---------------------------------------------------------------------------------------------
// S10f — the manual scan (spec §6, §8)

export const SCAN_TITLE = 'Scan';
export const SCAN_SUB =
  'Each scan starts only when you click. Every step shows here as it happens.';
export const RUN_SCAN = 'Run scan';
export const RUN_NEW_SCAN = 'Run new scan';
export const START_SCAN = 'Start scan';
export const CANCEL = 'Cancel';
export const LEARNING_NEEDS_PAGE = 'Learning needs this page open. Reading does not.';
export const WORKER_NOT_RUNNING = 'Scanning is not available right now. Please try again later.';
export const WAITING_FOR_WORKER = 'Waiting to start — scanning is not available right now.';
export const ALREADY_RUNNING = 'A scan is already running';
export const NOT_IN_SETUP = 'No longer in your setup';
export const NO_ACTIVE_RULES = 'Not checked — no active rules yet';
export const NEEDS_EXTENSION_SKIP = 'Skipped — needs the extension';

/** A dollar amount spent: always two decimals ("$0.00" is a real zero, the run spent nothing). */
const money = (usd: number): string => `$${usd.toFixed(2)}`;
/** A limit the owner set: "$5", or "$2.50" when it is not a whole number. */
const limitMoney = (usd: number): string =>
  Number.isInteger(usd) ? `$${String(usd)}` : money(usd);
const plural = (n: number, one: string, many: string): string =>
  `${String(n)} ${n === 1 ? one : many}`;

// The empty view (no run yet)
export const INTRO_TITLE = 'What a scan does';
export const INTRO_LINES = [
  'Learns each new site in your browser, with the extension, one site at a time.',
  "Reads your own promotions and your competitors' promotions.",
  ...(COMPLIANCE_REVIEW
    ? ['Checks your own promotions for compliance and updates the comparison.']
    : ['Updates the comparison.']),
] as const;
export const limitsLine = (limits: ScanLimits): string =>
  `Limits: ${limitMoney(limits.runUsd)} per scan, ${limitMoney(limits.monthUsd)} per month, ${String(limits.modelCalls)} AI calls per scan.`;
export const monthLimitReached = (limits: ScanLimits): string =>
  `The ${limitMoney(limits.monthUsd)} limit for this month is reached. A new scan can start next month.`;

/** Why a start was refused (spec §6.5). */
export function refusalText(code: string, limits: ScanLimits): string {
  if (code === 'worker_not_running') return WORKER_NOT_RUNNING;
  if (code === 'already_running') return ALREADY_RUNNING;
  if (code === 'month_limit') return monthLimitReached(limits);
  return 'The scan could not start.';
}

// The confirm dialog
export const DIALOG_TITLE = 'Run a scan';
export const TO_LEARN_HEADING = 'Sites to learn in your browser';
export const NOTHING_TO_LEARN = 'Every site is learned already.';
export const TO_READ_HEADING = 'Sources to read';
export const CHECKS_AFTER = 'Then your promotions are checked and the comparison is updated.';
export const runMaySpend = (runLimit: number): string =>
  `This run may spend up to ${limitMoney(runLimit)}.`;
/** Before the first run ever there is no month spend to show: a dash with this caption. */
export const MONTH_LABEL = 'This month:';
export const NO_SCAN_YET = 'no scan yet';
export const spendLine = (runLimit: number, monthSpent: number, monthLimit: number): string =>
  `This run may spend up to ${limitMoney(runLimit)}. This month: ${money(monthSpent)} of ${limitMoney(monthLimit)}.`;
export const WORKER_RUNNING = 'Scanning is available.';
export const CHECKING_EXTENSION = 'Looking for the browser extension';
export const SKIPPED_WITHOUT =
  'Without the extension these sites are skipped in this scan. You can still start: your other sources and competitors are read.';

// The run log
export const SHOW_ALL = 'Show all';
export const HIDE = 'Hide';
/** The folded finished promotion lines of a source (the run log, newest first). */
export const foldedSummary = (n: number): string =>
  `${plural(n, 'promotion', 'promotions')} done ·`;
/** The run header while a source's promotion pages are read. */
export const readingNow = (site: string, i: number, n: number): string =>
  `Reading ${site === YOUR_WEBSITE ? 'your website' : site} — promotion ${String(i)} of ${String(n)}`;
export const runningFor = (elapsed: string): string => `Running for ${elapsed}`;
export const OWN_HEADING = 'Your promotions';
export const CHECKS_HEADING = 'Checks';
export const COMPLIANCE_LABEL = 'Compliance';
export const COMPARISON_LABEL = 'Comparison';
export const REMOVED_SOURCE = 'A source no longer in your setup';
export const NOT_READ_YET = 'Not read yet';
export const READ_WAITING = 'Waiting for its turn';
export const CHECK_WAITING = 'Waits for reading to finish';
export const NOT_READ_RUN_ENDED = 'Not read — the scan ended before this source';
export const NOT_CHECKED_RUN_ENDED = 'Not checked — the scan ended first';
export const NOT_FINISHED_RUN_ENDED = 'Not finished — the scan ended before this source was done';
export const SKIPPED = 'Skipped';
export const SOURCE_FAILED = 'Could not read this source';
export const CHECK_FAILED = 'This check could not run';

/**
 * How a run ended (spec §6.1, §6.5); `worker_stopped` is a run whose worker died. The budget guard
 * stops BEFORE a call that could pass a money limit, so the limit itself may not be reached: the
 * words say what is true, that the next call could have passed it. The call limit is reached.
 */
export function endReason(code: string | undefined, limits: ScanLimits): string {
  switch (code) {
    case 'stopped_by_you':
      return STOPPED_BY_YOU;
    case 'run_limit':
      return `Stopped before the ${limitMoney(limits.runUsd)} spending limit for one scan could be passed`;
    case 'month_limit':
      return `Stopped before the ${limitMoney(limits.monthUsd)} spending limit for this month could be passed`;
    case 'call_limit':
      return `Stopped — the limit of ${String(limits.modelCalls)} AI calls was reached`;
    case 'no_credit':
      return 'Stopped — a problem on our side';
    case 'worker_stopped':
      return 'The scan stopped unexpectedly';
    default:
      return RUN_ENDED;
  }
}
export const RUN_ENDED = 'The scan ended';

/**
 * The notice of a run that ended before it finished. The limits are the run's own, as they were
 * when it started (the owner may have changed them since), so the words are in the past tense. (§7a: an unfinished scan says so, why, what
 * was left and what to do). `warning` for every early end the owner did not ask for; `info` when
 * the owner stopped it. Absent for a finished run.
 */
export interface StopNotice {
  readonly tone: 'warning' | 'info';
  readonly title: string;
  readonly why: string;
  readonly next: string;
}
export const STOP_TITLE = 'This scan stopped before it finished';
export const STOP_TITLE_BY_YOU = 'You stopped this scan';
export const NOT_FINISHED_LABEL = 'Not finished:';
export const RUN_AGAIN = 'To read the rest, run a new scan.';
/** The run header's state line of a run that ended early; the notice under it says why. */
export const STOPPED_EARLY = 'Stopped early';
export const STOPPED_BY_YOU = 'Stopped by you';
export function stopNotice(
  code: string | undefined,
  limits: ScanLimits,
  spentUsd: number,
): StopNotice {
  switch (code) {
    case 'stopped_by_you':
      return {
        tone: 'info',
        title: STOP_TITLE_BY_YOU,
        why: 'It stopped when you clicked Stop.',
        next: RUN_AGAIN,
      };
    case 'run_limit':
      return {
        tone: 'warning',
        title: STOP_TITLE,
        why: `This scan had a spending limit of ${limitMoney(limits.runUsd)}. It used ${money(spentUsd)} and stopped before the next step, because that step could have gone over the limit.`,
        next: RUN_AGAIN,
      };
    case 'month_limit':
      return {
        tone: 'warning',
        title: STOP_TITLE,
        why: `When this scan ran, all scans in one month had a spending limit of ${limitMoney(limits.monthUsd)} together. It stopped before the next step, because that step could have gone over the limit.`,
        next: RUN_AGAIN,
      };
    case 'call_limit':
      return {
        tone: 'warning',
        title: STOP_TITLE,
        why: `This scan could make up to ${String(limits.modelCalls)} AI calls, and it used all of them.`,
        next: RUN_AGAIN,
      };
    case 'no_credit':
    case 'worker_stopped':
    default:
      return {
        tone: 'warning',
        title: STOP_TITLE,
        why: 'The scan stopped because of a problem on our side.',
        next: 'Please run a new scan later.',
      };
  }
}
export const RUN_DONE = 'Scan finished';

/** A source the worker did not read, and why (a `skipped` step's reason code). */
export function skipText(code: string, limits: ScanLimits): string {
  switch (code) {
    case 'not_learned':
      return 'Skipped — this site is not learned yet';
    case 'learning_failed':
      return 'Skipped — learning this site did not work';
    case 'needs_extension':
      return NEEDS_EXTENSION_SKIP;
    case 'not_in_setup':
      return NOT_IN_SETUP;
    case 'busy':
      return 'Skipped — a scan of this site is already running';
    case 'run_ended':
      return NOT_READ_RUN_ENDED;
    case 'stopped_by_you':
      return 'Not read — stopped by you';
    case 'run_limit':
      return `Not read — the scan stopped before the ${limitMoney(limits.runUsd)} spending limit for one scan could be passed`;
    case 'month_limit':
      return `Not read — the scan stopped before the ${limitMoney(limits.monthUsd)} spending limit for this month could be passed`;
    case 'call_limit':
      return `Not read — the limit of ${String(limits.modelCalls)} AI calls was reached`;
    case 'no_credit':
      return 'Not read — the scan stopped because of a problem on our side';
    case 'retry_unknown':
      return 'Not read — this page cannot be read again on its own; run a new scan';
    default:
      return SKIPPED;
  }
}

/** A check that did not run, and why (a check step's reason code). */
export function checkSkipText(code: string): string {
  switch (code) {
    case 'no_active_rules':
      return NO_ACTIVE_RULES;
    case 'no_own_promotions':
      return NO_OWN_PROMOTIONS;
    case 'no_competitor_promotions':
      return NO_COMPETITOR_PROMOTIONS;
    case 'run_ended':
      return NOT_CHECKED_RUN_ENDED;
    default:
      return 'Not checked';
  }
}
export const NO_OWN_PROMOTIONS = 'Not compared — none of your promotions is stored yet';
export const NO_COMPETITOR_PROMOTIONS = 'Not compared — no competitor promotions are stored yet';
export const complianceChecked = (n: number): string =>
  `Checked ${String(n)} of your promotions — open Compliance`;
export const COMPARISON_UPDATED = 'Comparison updated — open Comparison and gaps';

// Reading events (ScanEvent kinds, apps/worker/src/scan.ts)
/**
 * A list read. With `split` (scans from 2026-12-07 on), how many of its cards are in the operator's
 * products and how many the site marks with no single product, when that is not all of them.
 */
export function listRead(
  n: number,
  split?: { readonly inProducts: number; readonly unmarked: number },
): string {
  const head = `List read — ${plural(n, 'promotion', 'promotions')}`;
  if (split === undefined || (split.inProducts === n && split.unmarked === 0)) return head;
  const unmarked =
    split.unmarked === 0 ? '' : `, ${String(split.unmarked)} not marked with a product`;
  return `${head}, ${String(split.inProducts)} in your products${unmarked}`;
}
export function listFailed(code: string): string {
  switch (code) {
    case 'blocked':
      return 'List not read — the site refused the visit';
    case 'geo_refused':
      return 'List not read — the site is not open to visitors from here';
    case 'timeout':
      return 'List not read — the site took too long to answer';
    case 'layout_changed':
      return 'List not read — the page looks different from when the site was learned';
    default:
      return 'List not read — the page could not be read';
  }
}
const promotionOf = (i: number, n: number, name?: string): string =>
  `promotion ${String(i)} of ${String(n)}${name === undefined ? '' : `: "${name}"`}`;
export const readingItem = (i: number, n: number, name?: string): string =>
  `Reading ${promotionOf(i, n, name)}`;
export const itemRead = (i: number, n: number, name?: string): string =>
  `Read ${promotionOf(i, n, name)}`;
/** A page whose promotions were all left out as other products (kept 0, at least one left out). */
export const itemNoneOfYours = (i: number, n: number, name?: string): string =>
  `Read ${promotionOf(i, n, name)} — none of your products`;
/** A page that kept no promotion with none left out as another product: no claim why. */
export const itemNoneRead = (i: number, n: number, name?: string): string =>
  `Read ${promotionOf(i, n, name)} — no promotion of your products was read from this page`;
export const itemUnchanged = (i: number, n: number, name?: string): string =>
  `Unchanged ${promotionOf(i, n, name)} — same text as last time, not read again`;
export const itemHalted = (i: number, n: number, name?: string): string =>
  `Not read ${promotionOf(i, n, name)} — the scan stopped`;
export function itemFailed(i: number, n: number, name: string | undefined, code: string): string {
  const why =
    code === 'unreadable'
      ? '— the page could not be read'
      : code === 'redirected'
        ? '— the page led to another address'
        : code === 'parse_failed'
          ? '— its text could not be understood'
          : code === 'not_sure'
            ? '— the AI was not sure about this promotion; it is read again next scan'
            : code === 'not_listed'
              ? '— it is no longer in the list of promotions'
              : '— it could not be read';
  return `Not read ${promotionOf(i, n, name)} ${why}`;
}
// Reading a page again (a "Not read" line's button, owner request 2026-12-03)
export const READ_AGAIN = 'Read again';
export const readAgainLabel = (i: number, name?: string): string =>
  `Read promotion ${String(i)} again${name === undefined ? '' : `: "${name}"`}`;
export function readAgainRefused(code: string): string {
  if (code === 'worker_not_running') return WORKER_NOT_RUNNING;
  if (code === 'already_running') return ALREADY_RUNNING;
  if (code === 'month_limit') return 'The spending limit for this month is reached.';
  return 'It could not start. Please try again.';
}

/**
 * A site's reading: `read` pages read (parsed or unchanged), of them `parsed` read this time (sent
 * to the model) and `kept` of those with an offer of the operator's products. With no page read
 * this time there is nothing to say about offers, so that part is left out (never "0 with").
 */
export function itemSummary(read: number, parsed: number, kept: number): string {
  const pages = `Read ${plural(read, 'promotion page', 'promotion pages')}`;
  if (parsed === 0) return pages;
  return `${pages} · ${String(parsed)} read this time: ${String(kept)} with casino or live casino offers, ${String(parsed - kept)} without`;
}
export const unchangedPart = (n: number): string => `${String(n)} unchanged since the last scan`;
export const outOfScopePart = (n: number): string =>
  `${plural(n, 'promotion', 'promotions')} for other products left out`;
export const partlyRead = (summary: string): string => `Partly read — ${summary}`;
export const documentRead = (n: number): string => `Read — ${plural(n, 'promotion', 'promotions')}`;
export const DOCUMENT_NOT_READ = 'Not read — the file could not be read';
export const alreadyRead = (date: string): string => `Already read on ${date}`;

/**
 * A learning failure as stored (`failureText` output, spec §6.2). Only a text `failureText` can
 * produce is shown; anything else gets its generic line.
 */
export function storedFailure(text: string): string {
  const generic = failureText('');
  const known = [
    'no_promotions_found',
    'no_item_links',
    'login_required',
    'no_tab',
    'timed out',
    'The extension did not answer',
    LOST_RUN,
  ].map(failureText);
  if (known.includes(text)) return text;
  const led = /^This address leads to (.+)\. Add that site as the competitor instead\.$/.exec(text);
  if (led?.[1] !== undefined && failureText(ledTo(led[1])) === text) return text;
  return generic;
}

// The run header and the history
export const RUN_STATE = {
  learning: 'Learning sites',
  queued: 'Waiting to read',
  running: 'Reading',
} as const;
export const runSpend = (spent: number, limit: number): string =>
  `${money(spent)} of ${limitMoney(limit)} this run`;
export const monthSpend = (spent: number, limit: number): string =>
  `${money(spent)} of ${limitMoney(limit)} this month`;
export const callsLine = (calls: number, cap: number): string =>
  `${String(calls)} of ${String(cap)} calls`;
export const STOPPING = 'Stopping — the page being read now finishes first';
export const EARLIER_RUNS = 'Earlier scans';
export const earlierRunLine = (date: string, outcome: string, spent: number): string =>
  `${date} · ${outcome} · ${money(spent)}`;
export const LINK_DASHBOARD = 'Dashboard';
export const LINK_COMPARE = 'Comparison and gaps';
export const LINK_COMPLIANCE = 'Compliance';
