import { describe, expect, it } from 'vitest';
import { forbiddenClaimsIn } from '@/copy/forbidden.ts';
import type { CaptureCompetitor } from '@/data/capture.ts';
import {
  type FailureReason,
  LOG_FORBIDDEN,
  logLine,
} from '../../../../../extension/src/recon/log.ts';
import * as copy from './copy.ts';
import type { CaptureStep, LiveLearning } from './steps.ts';
import {
  LOST_AFTER,
  captureSteps,
  countMiss,
  needsExtension,
  nextToLearn,
  settleRun,
  sourceSteps,
} from './steps.ts';

const fresh = (overrides: Partial<CaptureCompetitor> = {}): CaptureCompetitor => ({
  id: 'c-1',
  domain: 'leovegas.com',
  url: 'https://www.leovegas.com/promotions',
  learned: false,
  ...overrides,
});

const running = (log: string[]): LiveLearning => ({
  runId: 'run-1',
  state: { state: 'running', log },
});

const LOG = [
  'Opened leovegas.com/promotions',
  'Found 3 tabs: Casino, Live casino, Poker',
  "Skipped Poker — you don't run it",
  'Found 12 promotions',
];

const SCAN_WAITING: CaptureStep = { state: 'waiting', text: copy.SCAN_NOT_RUN };

describe('captureSteps (spec §5.3)', () => {
  it('a learned domain: already learned, server scan waiting', () => {
    expect(captureSteps(fresh({ learned: true }), undefined, 'connected')).toEqual([
      { state: 'done', text: copy.ALREADY_LEARNED },
      SCAN_WAITING,
    ]);
  });

  it('a learned domain reads the same whatever the extension state', () => {
    for (const ext of ['missing', 'not_chrome'] as const) {
      expect(captureSteps(fresh({ learned: true }), undefined, ext)).toEqual([
        { state: 'done', text: copy.ALREADY_LEARNED },
        SCAN_WAITING,
      ]);
    }
  });

  it('a scanned competitor: done with the promotion count of its run', () => {
    expect(
      captureSteps(fresh({ learned: true, scan: { promotions: 7 } }), undefined, 'connected'),
    ).toEqual([
      { state: 'done', text: copy.ALREADY_LEARNED },
      { state: 'done', text: copy.scanDone(7) },
    ]);
    expect(copy.scanDone(7)).toBe('Server scan — 7 promotions');
    expect(copy.scanDone(1)).toBe('Server scan — 1 promotion');
  });

  it('a new site with the extension connected waits for its turn', () => {
    expect(captureSteps(fresh(), undefined, 'connected')).toEqual([
      { state: 'waiting', text: copy.WAITING_TURN },
      SCAN_WAITING,
    ]);
  });

  it('a new site while learning is stopped says it will not start', () => {
    expect(captureSteps(fresh(), undefined, 'connected', true)).toEqual([
      { state: 'waiting', text: copy.NOT_STARTED_STOPPED },
      SCAN_WAITING,
    ]);
  });

  it('a new site being learned: log lines done, the last one in progress, skipped lines skipped', () => {
    expect(captureSteps(fresh(), running(LOG), 'connected')).toEqual([
      { state: 'done', text: LOG[0] },
      { state: 'done', text: LOG[1] },
      { state: 'skipped', text: LOG[2] },
      { state: 'in_progress', text: LOG[3] },
      SCAN_WAITING,
    ]);
  });

  it('a run that has not logged anything yet shows the opening line in progress', () => {
    expect(captureSteps(fresh(), running([]), 'connected')).toEqual([
      { state: 'in_progress', text: copy.STARTING },
      SCAN_WAITING,
    ]);
  });

  it('a finished run: every log line done, then Learned, then the server scan waiting', () => {
    const live: LiveLearning = {
      runId: 'run-1',
      state: { state: 'done', log: LOG, domain: 'leovegas.com' },
    };
    expect(captureSteps(fresh(), live, 'connected')).toEqual([
      { state: 'done', text: LOG[0] },
      { state: 'done', text: LOG[1] },
      { state: 'skipped', text: LOG[2] },
      { state: 'done', text: LOG[3] },
      { state: 'done', text: copy.LEARNED },
      SCAN_WAITING,
    ]);
    // After router.refresh() the manifest makes it learned; the live log still shows.
    expect(captureSteps(fresh({ learned: true }), live, 'connected')).toEqual(
      captureSteps(fresh(), live, 'connected'),
    );
  });

  it('a failed run: the log, then the reason in plain words as a failed step', () => {
    const live: LiveLearning = {
      runId: 'run-1',
      state: { state: 'failed', log: LOG.slice(0, 1), reason: 'login_required' },
    };
    expect(captureSteps(fresh(), live, 'connected')).toEqual([
      { state: 'done', text: LOG[0] },
      { state: 'failed', text: copy.notLearned(copy.failureText('login_required')) },
      SCAN_WAITING,
    ]);
  });

  // The extension's failure lines (apps/extension/src/recon/log.ts) are failures, never a tick.
  const OPENED = 'Opened leovegas.com/promotions';
  const FOUND = 'Found 12 promotions';
  const REASONS: readonly FailureReason[] = [
    'no_promotions_found',
    'no_item_links',
    'login_required',
  ];

  it('the extension words a run failure as failureText does, and a tab failure as "Could not read"', () => {
    for (const reason of REASONS) {
      expect(logLine({ kind: 'failed', reason })).toBe(copy.failureText(reason));
      expect(logLine({ kind: 'tab_failed', label: 'Casino', reason })).toMatch(/^Could not read\b/);
    }
  });

  it('a tab that could not be read is a failed step, while running and after the run', () => {
    const tabFailed = logLine({ kind: 'tab_failed', label: 'Casino', reason: 'no_item_links' });
    const log = [OPENED, tabFailed, FOUND];
    expect(captureSteps(fresh(), running(log), 'connected')).toEqual([
      { state: 'done', text: OPENED },
      { state: 'failed', text: tabFailed },
      { state: 'in_progress', text: FOUND },
      SCAN_WAITING,
    ]);
    // The last line, while the run goes on, is still a failure when it states one.
    expect(captureSteps(fresh(), running([OPENED, tabFailed]), 'connected')[1]).toEqual({
      state: 'failed',
      text: tabFailed,
    });
    const done: LiveLearning = {
      runId: 'run-1',
      state: { state: 'done', log, domain: 'leovegas.com' },
    };
    expect(captureSteps(fresh(), done, 'connected')).toEqual([
      { state: 'done', text: OPENED },
      { state: 'failed', text: tabFailed },
      { state: 'done', text: FOUND },
      { state: 'done', text: copy.LEARNED },
      SCAN_WAITING,
    ]);
  });

  it.each(REASONS)(
    'a run that failed with %s: no line is ticked, and its last line is not shown twice',
    (reason) => {
      const tabFailed = logLine({ kind: 'tab_failed', label: 'Casino', reason });
      const live: LiveLearning = {
        runId: 'run-1',
        state: {
          state: 'failed',
          log: [OPENED, tabFailed, logLine({ kind: 'failed', reason })],
          reason,
        },
      };
      expect(captureSteps(fresh(), live, 'connected')).toEqual([
        { state: 'done', text: OPENED },
        { state: 'failed', text: tabFailed },
        { state: 'failed', text: copy.notLearned(copy.failureText(reason)) },
        SCAN_WAITING,
      ]);
    },
  );

  it('a failure line that is not the stated reason stays, as a failed step', () => {
    const line = logLine({ kind: 'failed', reason: 'login_required' });
    const live: LiveLearning = {
      runId: 'run-1',
      state: { state: 'failed', log: [OPENED, line], reason: 'no_tab' },
    };
    expect(captureSteps(fresh(), live, 'connected')).toEqual([
      { state: 'done', text: OPENED },
      { state: 'failed', text: line },
      { state: 'failed', text: copy.notLearned(copy.failureText('no_tab')) },
      SCAN_WAITING,
    ]);
  });

  it('a stored failure (another tab, another day) shows the stored reason', () => {
    const reason = copy.failureText('no_promotions_found');
    expect(captureSteps(fresh({ lastFailure: reason }), undefined, 'connected')).toEqual([
      { state: 'failed', text: copy.notLearned(reason) },
      SCAN_WAITING,
    ]);
    expect(captureSteps(fresh({ lastFailure: reason }), undefined, 'missing')).toEqual([
      { state: 'failed', text: copy.notLearned(reason) },
      SCAN_WAITING,
    ]);
  });

  it('a new site without the extension needs it; outside Chrome it needs Chrome', () => {
    expect(captureSteps(fresh(), undefined, 'missing')).toEqual([
      { state: 'waiting', text: copy.NEEDS_EXTENSION },
      SCAN_WAITING,
    ]);
    expect(captureSteps(fresh(), undefined, 'not_chrome')).toEqual([
      { state: 'waiting', text: copy.NEEDS_CHROME },
      SCAN_WAITING,
    ]);
  });

  it('a competitor without a stored page address is never learned', () => {
    const noUrl = fresh();
    delete (noUrl as { url?: string }).url;
    for (const ext of ['connected', 'missing', 'not_chrome'] as const) {
      expect(captureSteps(noUrl, undefined, ext)).toEqual([
        { state: 'waiting', text: copy.NO_URL },
        SCAN_WAITING,
      ]);
    }
  });
});

describe('needsExtension', () => {
  it('only a new site with an address, no run and no stored failure', () => {
    expect(needsExtension(fresh(), undefined)).toBe(true);
    expect(needsExtension(fresh({ learned: true }), undefined)).toBe(false);
    expect(needsExtension(fresh({ lastFailure: 'x' }), undefined)).toBe(false);
    expect(needsExtension(fresh(), running([]))).toBe(false);
    const noUrl = fresh();
    delete (noUrl as { url?: string }).url;
    expect(needsExtension(noUrl, undefined)).toBe(false);
  });
});

describe('nextToLearn', () => {
  const a = fresh({ id: 'c-a', domain: 'a.com', url: 'https://a.com/promos' });
  const b = fresh({ id: 'c-b', domain: 'b.com', url: 'https://b.com/promos' });
  const c = fresh({ id: 'c-c', domain: 'c.com', url: 'https://c.com/promos' });

  it('the first competitor not learned', () => {
    expect(nextToLearn([{ ...a, learned: true }, b, c], {}, false)).toBe('c-b');
  });

  it('skips a failed one: a failure is never retried by itself', () => {
    expect(
      nextToLearn([{ ...a, lastFailure: 'Found no promotions on this page' }, b], {}, false),
    ).toBe('c-b');
  });

  it('skips one without a stored page address', () => {
    const noUrl = { ...a };
    delete (noUrl as { url?: string }).url;
    expect(nextToLearn([noUrl, b], {}, false)).toBe('c-b');
  });

  it('starts nothing while a site is being learned (one site at a time)', () => {
    expect(nextToLearn([a, b], { 'c-a': running(['Opened a.com/promos']) }, false)).toBeUndefined();
  });

  it('skips a site whose run ended on this page, before the refresh shows it', () => {
    const done: LiveLearning = { runId: 'r', state: { state: 'done', log: [], domain: 'a.com' } };
    const failed: LiveLearning = {
      runId: 'r2',
      state: { state: 'failed', log: [], reason: 'no_tab' },
    };
    expect(nextToLearn([a, b, c], { 'c-a': done, 'c-b': failed }, false)).toBe('c-c');
  });

  it('returns undefined when stopped', () => {
    expect(nextToLearn([a, b], {}, true)).toBeUndefined();
  });

  it('when stopped, starts only a site the operator retried ("Try again")', () => {
    expect(nextToLearn([a, b], {}, true, new Set(['c-b']))).toBe('c-b');
    // Not before its stored failure is cleared (the refresh after "Try again").
    expect(
      nextToLearn(
        [a, { ...b, lastFailure: 'Found no promotions on this page' }],
        {},
        true,
        new Set(['c-b']),
      ),
    ).toBeUndefined();
    // Still one site at a time.
    expect(
      nextToLearn([a, b], { 'c-a': running(['Opened a.com/promos']) }, true, new Set(['c-b'])),
    ).toBeUndefined();
  });

  it('returns undefined when nothing is left', () => {
    expect(nextToLearn([{ ...a, learned: true }], {}, false)).toBeUndefined();
    expect(nextToLearn([], {}, false)).toBeUndefined();
  });
});

describe('settleRun', () => {
  const run = running(['Opened leovegas.com/promotions']);

  it('a lost run is a failure with its own reason, keeping the log seen so far', () => {
    const next = settleRun('leovegas.com', run, 'lost');
    expect(next).toEqual({
      runId: 'run-1',
      state: { state: 'failed', log: ['Opened leovegas.com/promotions'], reason: copy.LOST_RUN },
    });
    expect(copy.failureText(copy.LOST_RUN)).toBe('The extension lost track of this run.');
    // A failure: never picked again by itself, and "Try again" is shown.
    expect(nextToLearn([fresh()], { 'c-1': next }, false)).toBeUndefined();
    expect(captureSteps(fresh(), next, 'connected')).toContainEqual({
      state: 'failed',
      text: copy.notLearned('The extension lost track of this run.'),
    });
  });

  it('done on another domain is a failure naming where the address leads', () => {
    const next = settleRun('leovegas.com', run, {
      state: 'done',
      log: LOG,
      domain: 'www.LeoVegas.se',
    });
    expect(next).toEqual({
      runId: 'run-1',
      state: { state: 'failed', log: LOG, reason: copy.ledTo('leovegas.se') },
    });
    expect(copy.failureText(copy.ledTo('leovegas.se'))).toBe(
      'This address leads to leovegas.se. Add that site as the competitor instead.',
    );
  });

  it('done on the same domain, www and letter case aside, is learned', () => {
    const done = { state: 'done', log: LOG, domain: 'www.leovegas.com' } as const;
    expect(settleRun('LeoVegas.com', run, done)).toEqual({ runId: 'run-1', state: done });
  });

  it('running and failed answers pass through', () => {
    const still = { state: 'running', log: LOG } as const;
    const failed = { state: 'failed', log: LOG, reason: 'no_tab' } as const;
    expect(settleRun('leovegas.com', run, still)).toEqual({ runId: 'run-1', state: still });
    expect(settleRun('leovegas.com', run, failed)).toEqual({ runId: 'run-1', state: failed });
  });

  it('a malformed domain in a led-to reason is never shown', () => {
    expect(copy.failureText('led_to:<b>x</b>')).toBe(copy.failureText('something new'));
    expect(copy.failureText('led_to:')).toBe(copy.failureText('something new'));
  });
});

describe('countMiss (a run is lost only after misses while the extension answers pings)', () => {
  it('counts a miss while connected', () => {
    expect(countMiss(undefined, true)).toEqual({ misses: 1, lost: false });
    expect(countMiss(1, true)).toEqual({ misses: 2, lost: false });
  });

  it('is lost at LOST_AFTER misses in a row while connected', () => {
    expect(LOST_AFTER).toBe(3);
    expect(countMiss(2, true)).toEqual({ misses: 3, lost: true });
  });

  it('a tick without the extension resets the count: an outage never loses a live run', () => {
    expect(countMiss(2, false)).toEqual({ misses: 0, lost: false });
    expect(countMiss(undefined, false)).toEqual({ misses: 0, lost: false });
  });

  it('2 misses while disconnected and 1 while connected is not lost', () => {
    let misses: number | undefined;
    let lost = false;
    for (const connected of [false, false, true]) {
      ({ misses, lost } = countMiss(misses, connected));
    }
    expect(lost).toBe(false);
    expect(misses).toBe(1);
  });
});

describe('sourceSteps', () => {
  it('the website and each file wait for reading', () => {
    expect(
      sourceSteps(
        [
          { id: 's1', kind: 'website', name: 'https://acme.example/promotions' },
          { id: 's2', kind: 'document', name: 'q3-promos.pdf' },
        ],
        true,
      ),
    ).toEqual([
      {
        id: 's1',
        label: copy.YOUR_WEBSITE,
        detail: 'https://acme.example/promotions',
        step: { state: 'waiting', text: copy.READING_NOT_RUN },
      },
      {
        id: 's2',
        label: 'q3-promos.pdf',
        step: { state: 'waiting', text: copy.READING_NOT_RUN },
      },
    ]);
  });

  it('no website: skipped with the reason', () => {
    expect(sourceSteps([], false)).toEqual([
      {
        id: 'website',
        label: copy.YOUR_WEBSITE,
        step: { state: 'skipped', text: copy.NO_WEBSITE },
      },
    ]);
  });
});

/** Every string the capture screen can show: the copy file's values, called where they are functions. */
function allCopy(): string[] {
  const out: string[] = [];
  const add = (value: unknown): void => {
    if (typeof value === 'string') out.push(value);
    else if (Array.isArray(value)) value.forEach(add);
    else if (typeof value === 'function') {
      // Each copy function takes one number or one string; an argument of the other kind throws.
      for (const arg of [0, 1, 7, 'leovegas.com', 'no_tab', 'timed out while: opening', 'other']) {
        try {
          add((value as (a: unknown) => unknown)(arg));
        } catch {
          // not this function's kind of argument
        }
      }
    } else if (value !== null && typeof value === 'object') Object.values(value).forEach(add);
  };
  Object.values(copy).forEach(add);
  for (const reason of [
    'no_promotions_found',
    'no_item_links',
    'login_required',
    'no_tab',
    'timed out while: reading the list',
    'The extension did not answer',
    'app origin does not match the sender',
    'something new',
    'lost_run',
    'led_to:leovegas.se',
    'led_to:<b>x</b>',
  ])
    out.push(copy.failureText(reason));
  return out;
}

describe('capture copy (spec §7)', () => {
  const texts = allCopy();

  it('a failed step is read out as failed', () => {
    expect(copy.STEP_STATE_LABEL.failed).toBe('Failed');
  });

  it('reads every copy value (not vacuous)', () => {
    expect(texts.length).toBeGreaterThan(30);
    expect(texts).toContain(copy.ALREADY_LEARNED);
  });

  it.each(texts)('"%s" makes no timing promise', (text) => {
    expect(forbiddenClaimsIn(text)).toEqual([]);
  });

  it.each(texts)('"%s" shows no machinery', (text) => {
    expect(LOG_FORBIDDEN.test(text)).toBe(false);
  });

  it('the failure reasons are plain words, never the extension code', () => {
    expect(copy.failureText('no_tab')).not.toMatch(/_/);
    expect(copy.failureText('app origin does not match the sender')).toBe(
      copy.failureText('something new'),
    );
    expect(copy.failureText('timed out while: reading the list')).not.toMatch(/reading the list/);
  });

  it('the spec lines are verbatim', () => {
    expect(copy.CAPTURE_TITLE).toBe('Your first scan');
    expect(copy.ALREADY_LEARNED).toBe('Already learned — BetPromoAI knows how to read this site');
    expect(copy.SCAN_NOT_RUN).toBe('Server scan — not run yet');
    expect(copy.LEARNED).toBe('Learned');
    expect(copy.STOPS_AFTER_CURRENT).toBe('Stops after the current site');
    expect(copy.READING_NOT_RUN).toBe('Reading your promotions — not run yet');
    expect(copy.EMPTY_TITLE).toBe('Nothing to scan yet');
    expect(copy.NO_URL).toBe('No promotions page address saved');
    expect(copy.TRY_AGAIN).toBe('Try again');
  });

  it('every step text a competitor can show passes both checks', () => {
    const live: LiveLearning[] = [
      running(LOG),
      running([]),
      { runId: 'r', state: { state: 'done', log: LOG, domain: 'leovegas.com' } },
      { runId: 'r', state: { state: 'failed', log: LOG, reason: 'no_item_links' } },
    ];
    const competitors = [
      fresh(),
      fresh({ learned: true }),
      fresh({ learned: true, scan: { promotions: 3 } }),
      fresh({ lastFailure: copy.failureText('no_tab') }),
    ];
    for (const c of competitors)
      for (const l of [undefined, ...live])
        for (const ext of ['connected', 'missing', 'not_chrome'] as const)
          for (const step of captureSteps(c, l, ext)) {
            expect(forbiddenClaimsIn(step.text)).toEqual([]);
            expect(LOG_FORBIDDEN.test(step.text)).toBe(false);
          }
  });
});
