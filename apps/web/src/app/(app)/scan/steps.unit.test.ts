import { describe, expect, it } from 'vitest';
import { forbiddenClaimsIn } from '@/copy/forbidden.ts';
import {
  type FailureReason,
  LOG_FORBIDDEN,
  logLine,
} from '../../../../../extension/src/recon/log.ts';
import * as copy from './copy.ts';
import type { RunRow, StepRow } from '../../../../../worker/src/manual/store.ts';
import type { LiveLearning } from './steps.ts';
import {
  LOST_AFTER,
  countMiss,
  reconSteps,
  reportLines,
  settleRun,
  unsettledLearnItems,
} from './steps.ts';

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

const scanRun = (over: Partial<RunRow> = {}): RunRow => ({
  id: 9,
  status: 'learning',
  createdAt: '2026-11-30T10:00:00.000Z',
  stopRequested: false,
  limits: { runUsd: 5, monthUsd: 10, modelCalls: 150 },
  spentUsd: 0,
  modelCalls: 0,
  items: [
    { key: 'own-website', learn: true },
    { key: 'doc:d-1', learn: false },
    { key: 'competitor:c-a', learn: true },
    { key: 'competitor:c-b', learn: false },
    { key: 'competitor:c-c', learn: true },
    { key: 'compliance', learn: false },
    { key: 'comparison', learn: false },
  ],
  ...over,
});

const outcome = (id: number, itemKey: StepRow['itemKey']): StepRow => ({
  id,
  itemKey,
  phase: 'learn',
  kind: 'learn_outcome',
  data: { kind: 'learned' },
  state: 'done',
  at: '2026-11-30T10:00:00.000Z',
});

// S10d's auto-learning without a run (O3) is replaced by M1: the log is the run's stored steps,
// and the page learns only the run's own learn items (S10f spec §6.2).
describe('reconSteps (the extension log as steps)', () => {
  it('log lines done, the last one in progress while the site is learned, skipped lines skipped', () => {
    expect(reconSteps(LOG, true)).toEqual([
      { state: 'done', text: LOG[0] },
      { state: 'done', text: LOG[1] },
      { state: 'skipped', text: LOG[2] },
      { state: 'in_progress', text: LOG[3] },
    ]);
  });

  it('after the run every line is done, skipped lines aside', () => {
    expect(reconSteps(LOG, false)).toEqual([
      { state: 'done', text: LOG[0] },
      { state: 'done', text: LOG[1] },
      { state: 'skipped', text: LOG[2] },
      { state: 'done', text: LOG[3] },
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

  it('a tab that could not be read is a failed step, while learning and after', () => {
    const tabFailed = logLine({ kind: 'tab_failed', label: 'Casino', reason: 'no_item_links' });
    const log = [OPENED, tabFailed, FOUND];
    expect(reconSteps(log, true)).toEqual([
      { state: 'done', text: OPENED },
      { state: 'failed', text: tabFailed },
      { state: 'in_progress', text: FOUND },
    ]);
    // The last line, while learning goes on, is still a failure when it states one.
    expect(reconSteps([OPENED, tabFailed], true)[1]).toEqual({ state: 'failed', text: tabFailed });
    expect(reconSteps(log, false)).toEqual([
      { state: 'done', text: OPENED },
      { state: 'failed', text: tabFailed },
      { state: 'done', text: FOUND },
    ]);
  });

  it.each(REASONS)('the failure line of a run that failed with %s is a failed step', (reason) => {
    expect(reconSteps([OPENED, logLine({ kind: 'failed', reason })], false)).toEqual([
      { state: 'done', text: OPENED },
      { state: 'failed', text: copy.failureText(reason) },
    ]);
  });
});

describe('unsettledLearnItems (which sites this run still has to learn)', () => {
  it('the learn items in run order without a learn outcome', () => {
    expect(unsettledLearnItems(scanRun(), [], new Set())).toEqual([
      'own-website',
      'competitor:c-a',
      'competitor:c-c',
    ]);
  });

  it('an item with a stored outcome, or one settled on this page before the poll shows it, is done', () => {
    expect(
      unsettledLearnItems(scanRun(), [outcome(1, 'own-website')], new Set(['competitor:c-a'])),
    ).toEqual(['competitor:c-c']);
  });

  it('a recon line alone does not settle an item', () => {
    const line: StepRow = { ...outcome(2, 'own-website'), kind: 'recon_line', data: { text: 'x' } };
    expect(unsettledLearnItems(scanRun(), [line], new Set())[0]).toBe('own-website');
  });

  it('nothing to learn: empty', () => {
    expect(
      unsettledLearnItems(
        scanRun({ items: [{ key: 'competitor:c-b', learn: false }] }),
        [],
        new Set(),
      ),
    ).toEqual([]);
  });
});

describe('reportLines (what one learning report carries)', () => {
  it('each line at most 500 characters, at most 200 lines, from the start of the log', () => {
    const long = 'x'.repeat(600);
    const out = reportLines([long, ...Array.from({ length: 250 }, (_, i) => `line ${String(i)}`)]);
    expect(out).toHaveLength(200);
    expect(out[0]).toHaveLength(500);
    expect(out[1]).toBe('line 0');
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
    // Reported as a failed outcome, so the run moves on and the site is not restarted by itself.
    expect(copy.storedFailure(copy.failureText(copy.LOST_RUN))).toBe(
      'The extension lost track of this run.',
    );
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

  // A money amount ("$5") is a limit the owner set, not machinery: it is taken out first.
  it.each(texts)('"%s" shows no machinery', (text) => {
    expect(LOG_FORBIDDEN.test(text.replace(/\$\d+(?:\.\d{2})?/g, ''))).toBe(false);
  });

  it('the failure reasons are plain words, never the extension code', () => {
    expect(copy.failureText('no_tab')).not.toMatch(/_/);
    expect(copy.failureText('app origin does not match the sender')).toBe(
      copy.failureText('something new'),
    );
    expect(copy.failureText('timed out while: reading the list')).not.toMatch(/reading the list/);
  });

  it('the spec lines are verbatim', () => {
    expect(copy.ALREADY_LEARNED).toBe('Already learned — BetPromoAI knows how to read this site');
    expect(copy.LEARNED).toBe('Learned');
    expect(copy.EMPTY_TITLE).toBe('Nothing to scan yet');
  });

  it('every learning log step passes both checks', () => {
    const logs = [LOG, [], ['Opened leovegas.com/promotions', copy.failureText('no_item_links')]];
    for (const log of logs)
      for (const last of [true, false])
        for (const step of reconSteps(log, last)) {
          expect(forbiddenClaimsIn(step.text)).toEqual([]);
          expect(LOG_FORBIDDEN.test(step.text)).toBe(false);
        }
  });
});
