/**
 * Every string of the capture screen `/scan` (S10d spec §5.3, §7). The forbidden-claims test and
 * the machinery check (`LOG_FORBIDDEN`) read this file. No line promises a time: nothing here runs
 * by itself after create (owner decision O3).
 */
import type { StepState } from './steps.ts';

export {
  CHROME_WEB_STORE,
  DOWNLOAD_EXTENSION,
  GUIDE_STEPS,
} from '../../(onboarding)/onboarding/copy.ts';

export const CAPTURE_TITLE = 'Your first scan';
export const CAPTURE_SUB =
  'What happens next for each competitor and each of your own sources, and why.';
export const COMPETITORS_HEADING = 'Competitors';
export const SOURCES_HEADING = 'Your sources';
/** The header link to the sources screen `/scan/sources`. */
export const SOURCES_LINK = 'See every source';

/**
 * The dashboard's way back to this screen, shown while a competitor site is not learned yet
 * (owner decision, S10d final review).
 */
export const FINISH_SETUP = 'Finish setting up your scan';
export const unlearnedLine = (count: number): string =>
  `${String(count)} competitor ${count === 1 ? 'site is' : 'sites are'} not learned yet.`;

// One competitor's steps
export const ALREADY_LEARNED = 'Already learned — BetPromoAI knows how to read this site';
export const LEARNED = 'Learned';
export const SCAN_NOT_RUN = 'Server scan — not run yet';
export const scanDone = (promotions: number): string =>
  `Server scan — ${String(promotions)} ${promotions === 1 ? 'promotion' : 'promotions'}`;
export const NO_URL = 'No promotions page address saved';
export const WAITING_TURN = 'Waiting for its turn — one site is learned at a time';
export const NOT_STARTED_STOPPED = 'Not started — learning was stopped on this page';
export const STARTING = 'Opening the site in your browser';
export const NEEDS_EXTENSION = 'Needs the extension — this site is learned in your own browser';
export const NEEDS_CHROME = 'Needs Google Chrome — this site is learned in your own browser';
export const notLearned = (reason: string): string => `Not learned — ${reason}`;
export const TRY_AGAIN = 'Try again';

/** Screen-reader names of the step states; the icon carries the same meaning visually. */
export const STEP_STATE_LABEL: Readonly<Record<StepState, string>> = {
  done: 'Done',
  in_progress: 'In progress',
  waiting: 'Waiting',
  skipped: 'Skipped',
  failed: 'Failed',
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
export const STOPS_AFTER_CURRENT = 'Stops after the current site';
export const STOPPED = 'Stopped — no other site is started. Reload the page to start again.';
export const LEAVE_PAGE =
  'The site being learned now finishes in your browser extension if you leave this page. The next site starts when you come back here.';

// The extension-required block (screen 9)
export const blockedTitle = (domain: string): string => `${domain} needs the browser extension`;
export const BLOCKED_WHY =
  'This site is learned in your own browser, so it can only be read with the extension installed.';
export const BLOCKED_RESUME =
  'This page notices the install by itself and starts learning this site. Other competitors are not held up.';
export const BLOCKED_NOT_CHROME =
  'The extension works in Google Chrome only. Open this page in Chrome to learn this site.';

// Own sources
export const YOUR_WEBSITE = 'Your website';
/** No website row: the operator said "Not yet", or said yes without giving a promotions page. */
export const NO_WEBSITE = 'No website address was given at setup';
export const READING_NOT_RUN = 'Reading your promotions — not run yet';

// Empty state
export const EMPTY_TITLE = 'Nothing to scan yet';
export const EMPTY_SUB = 'This project has no competitors and no sources of your own.';
