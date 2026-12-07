import { describe, expect, it } from 'vitest';
import { LOG_FORBIDDEN } from '../../../../../extension/src/recon/log.ts';
import { forbiddenClaimsIn } from '@/copy/forbidden.ts';
import type { CaptureCompetitor, CaptureSource } from '@/data/capture.ts';
import type { RunFeed } from '@/data/manual-scan.ts';
import type { RunRow, StepRow } from '../../../../../worker/src/manual/store.ts';
import * as copy from './copy.ts';
import type { RunBlock } from './run-steps.ts';
import {
  earlierRuns,
  elapsedText,
  feedCursor,
  mergeSteps,
  runBlocks,
  runHeader,
  runProgress,
  unfinishedKeys,
} from './run-steps.ts';

const limits = { runUsd: 5, monthUsd: 10, modelCalls: 150 };

const sources: CaptureSource[] = [
  { id: 's-web', kind: 'website', name: 'https://acme.example/promotions' },
  { id: 's-doc', kind: 'document', name: 'terms.pdf' },
];
const competitors: CaptureCompetitor[] = [
  { id: 'c-1', domain: 'vbet.am', url: 'https://www.vbet.am/promotions', learned: false },
  { id: 'c-2', domain: 'adjarabet.am', url: 'https://adjarabet.am/promos', learned: true },
];

const ITEMS: RunRow['items'] = [
  { key: 'own-website', learn: true },
  { key: 'doc:s-doc', learn: false },
  { key: 'competitor:c-1', learn: true },
  { key: 'competitor:c-2', learn: false },
  { key: 'compliance', learn: false },
  { key: 'comparison', learn: false },
];

const run = (over: Partial<RunRow> = {}): RunRow => ({
  id: 7,
  status: 'running',
  createdAt: '2026-11-30T10:00:00.000Z',
  stopRequested: false,
  limits,
  spentUsd: 0,
  modelCalls: 0,
  items: ITEMS,
  ...over,
});

let nextId = 1;
const step = (
  itemKey: StepRow['itemKey'],
  phase: StepRow['phase'],
  kind: string,
  state: StepRow['state'],
  data: Record<string, unknown> = {},
  id = nextId++,
): StepRow => ({ id, itemKey, phase, kind, data, state, at: '2026-11-30T10:00:00.000Z' });

const feed = (over: Partial<RunFeed> = {}): RunFeed => ({
  steps: [],
  workerRunning: true,
  monthSpent: 0,
  recent: [],
  ...over,
});

const blockOf = (blocks: readonly RunBlock[], key: string): RunBlock => {
  const block = blocks.find((b) => b.key === key);
  if (block === undefined) throw new Error(`no block ${key}`);
  return block;
};

describe('runBlocks (spec §6.4, §8)', () => {
  it('no run → one waiting step per source, nothing done', () => {
    const blocks = runBlocks(feed(), sources, competitors);
    expect(blocks.map((b) => [b.key, b.section, b.label])).toEqual([
      ['own-website', 'own', copy.YOUR_WEBSITE],
      ['doc:s-doc', 'own', 'terms.pdf'],
      ['competitor:c-1', 'competitors', 'vbet.am'],
      ['competitor:c-2', 'competitors', 'adjarabet.am'],
    ]);
    expect(blockOf(blocks, 'own-website').detail).toBe('https://acme.example/promotions');
    for (const b of blocks) {
      expect(b.steps).toEqual([{ state: 'waiting', text: copy.NOT_READ_YET }]);
    }
  });

  it('a run in order: own sources, competitors, then the two checks', () => {
    const blocks = runBlocks(feed({ run: run() }), sources, competitors);
    expect(blocks.map((b) => [b.key, b.section])).toEqual([
      ['own-website', 'own'],
      ['doc:s-doc', 'own'],
      ['competitor:c-1', 'competitors'],
      ['competitor:c-2', 'competitors'],
      ['compliance', 'checks'],
      ['comparison', 'checks'],
    ]);
    expect(blockOf(blocks, 'compliance').label).toBe(copy.COMPLIANCE_LABEL);
    expect(blockOf(blocks, 'comparison').label).toBe(copy.COMPARISON_LABEL);
  });

  it('an item with no step yet is one waiting line; nothing is done before its event', () => {
    const blocks = runBlocks(feed({ run: run({ status: 'learning' }) }), sources, competitors);
    expect(blockOf(blocks, 'own-website').steps).toEqual([
      { state: 'waiting', text: copy.WAITING_TURN },
    ]);
    expect(blockOf(blocks, 'doc:s-doc').steps).toEqual([
      { state: 'waiting', text: copy.READ_WAITING },
    ]);
    expect(blockOf(blocks, 'compliance').steps).toEqual([
      { state: 'waiting', text: copy.CHECK_WAITING },
    ]);
    // A site learned before the run says so (a stored manifest), then waits for reading.
    expect(blockOf(blocks, 'competitor:c-2').steps).toEqual([
      { state: 'done', text: copy.ALREADY_LEARNED },
      { state: 'waiting', text: copy.READ_WAITING },
    ]);
    for (const b of blocks) {
      if (b.key === 'competitor:c-2') continue;
      expect(b.steps.some((s) => s.state === 'done')).toBe(false);
    }
  });

  it('item_started without an end is in progress; item_parsed makes it done', () => {
    const started = step('competitor:c-2', 'read', 'item_started', 'in_progress', {
      index: 4,
      total: 12,
      name: 'Weekly cashback',
    });
    const before = runBlocks(feed({ run: run(), steps: [started] }), sources, competitors);
    expect(blockOf(before, 'competitor:c-2').steps.at(-1)).toEqual({
      state: 'in_progress',
      text: 'Reading promotion 4 of 12: "Weekly cashback"',
    });
    const parsed: StepRow = {
      ...started,
      state: 'done',
      data: { ...started.data, end: 'item_parsed', kept: 2 },
    };
    const after = runBlocks(feed({ run: run(), steps: [parsed] }), sources, competitors);
    expect(blockOf(after, 'competitor:c-2').steps.at(-1)).toEqual({
      state: 'done',
      text: copy.itemRead(4, 12, 'Weekly cashback'),
    });
  });

  it('the other page endings keep their own state and words', () => {
    const base = { index: 2, total: 5, name: 'Spin week' };
    const cases: [StepRow['state'], Record<string, unknown>, string][] = [
      ['done', { end: 'item_unchanged' }, copy.itemUnchanged(2, 5, 'Spin week')],
      [
        'done',
        { end: 'item_parsed', kept: 0, outOfScope: 2 },
        copy.itemNoneOfYours(2, 5, 'Spin week'),
      ],
      // Kept none with no promotion left out as another product: no evidence, a neutral line.
      [
        'done',
        { end: 'item_parsed', kept: 0, outOfScope: 0 },
        copy.itemNoneRead(2, 5, 'Spin week'),
      ],
      ['done', { end: 'item_parsed', kept: 0 }, copy.itemNoneRead(2, 5, 'Spin week')],
      [
        'failed',
        { end: 'item_failed', failure: 'unreadable' },
        copy.itemFailed(2, 5, 'Spin week', 'unreadable'),
      ],
      ['skipped', { end: 'halted' }, copy.itemHalted(2, 5, 'Spin week')],
      ['failed', { end: 'internal' }, copy.itemFailed(2, 5, 'Spin week', 'internal')],
    ];
    for (const [state, data, text] of cases) {
      const s = step('competitor:c-2', 'read', 'item_started', state, { ...base, ...data });
      const blocks = runBlocks(feed({ run: run(), steps: [s] }), sources, competitors);
      expect(blockOf(blocks, 'competitor:c-2').steps.at(-1)).toEqual({ state, text });
    }
  });

  it('a skipped item carries its reason', () => {
    const cases: [string, string][] = [
      ['learning_failed', copy.skipText('learning_failed', limits)],
      ['needs_extension', copy.NEEDS_EXTENSION_SKIP],
      ['not_in_setup', copy.NOT_IN_SETUP],
      ['stopped_by_you', 'Not read — stopped by you'],
      [
        'run_limit',
        'Not read — the scan stopped before the $5 spending limit for one scan could be passed',
      ],
      ['something_new', copy.SKIPPED],
    ];
    for (const [reason, text] of cases) {
      const s = step('competitor:c-1', 'read', 'skipped', 'skipped', { reason });
      const blocks = runBlocks(feed({ run: run(), steps: [s] }), sources, competitors);
      expect(blockOf(blocks, 'competitor:c-1').steps.at(-1)).toEqual({ state: 'skipped', text });
    }
    // The code itself is never shown.
    expect(copy.skipText('something_new', limits)).not.toContain('something_new');
  });

  it('compliance with no active rules is skipped, not done', () => {
    const s = step('compliance', 'check', 'compliance', 'skipped', { reason: 'no_active_rules' });
    const blocks = runBlocks(
      feed({ run: run({ status: 'done' }), steps: [s] }),
      sources,
      competitors,
    );
    expect(blockOf(blocks, 'compliance').steps).toEqual([
      { state: 'skipped', text: copy.NO_ACTIVE_RULES },
    ]);
  });

  it('the checks: done with their counts, skipped with their reasons, failed generically', () => {
    const steps = [
      step('compliance', 'check', 'compliance', 'done', { checked: 3 }),
      step('comparison', 'check', 'comparison', 'skipped', { reason: 'no_own_promotions' }),
    ];
    const blocks = runBlocks(feed({ run: run({ status: 'done' }), steps }), sources, competitors);
    expect(blockOf(blocks, 'compliance').steps).toEqual([
      { state: 'done', text: 'Checked 3 of your promotions — open Compliance' },
    ]);
    expect(blockOf(blocks, 'comparison').steps).toEqual([
      { state: 'skipped', text: copy.NO_OWN_PROMOTIONS },
    ]);
    const done = runBlocks(
      feed({
        run: run({ status: 'done' }),
        steps: [step('comparison', 'check', 'comparison', 'done', {})],
      }),
      sources,
      competitors,
    );
    expect(blockOf(done, 'comparison').steps).toEqual([
      { state: 'done', text: 'Comparison updated — open Comparison and gaps' },
    ]);
    const failed = runBlocks(
      feed({
        run: run({ status: 'done' }),
        steps: [step('compliance', 'check', 'check_failed', 'failed', { failure: 'internal' })],
      }),
      sources,
      competitors,
    );
    expect(blockOf(failed, 'compliance').steps).toEqual([
      { state: 'failed', text: copy.CHECK_FAILED },
    ]);
  });

  it("says how many of a list's cards are in your products when the step records it", () => {
    const steps = [
      step('competitor:c-2', 'read', 'list_read', 'done', {
        listId: 'all',
        count: 25,
        inProducts: 8,
        unmarked: 4,
      }),
    ];
    const blocks = runBlocks(feed({ run: run(), steps }), sources, competitors);
    expect(blockOf(blocks, 'competitor:c-2').steps).toContainEqual({
      state: 'done',
      text: 'List read — 25 promotions, 8 in your products, 4 not marked with a product',
    });
  });

  it('list and document events in words', () => {
    const steps = [
      step('own-website', 'read', 'list_read', 'done', { listId: 'casino', count: 12 }),
      step('competitor:c-2', 'read', 'list_failed', 'failed', {
        listId: 'casino',
        failure: 'geo_refused',
      }),
      step('doc:s-doc', 'read', 'document_read', 'done', { promotions: 3 }),
    ];
    const blocks = runBlocks(feed({ run: run(), steps }), sources, competitors);
    expect(blockOf(blocks, 'own-website').steps).toContainEqual({
      state: 'done',
      text: 'List read — 12 promotions',
    });
    expect(blockOf(blocks, 'competitor:c-2').steps).toContainEqual({
      state: 'failed',
      text: copy.listFailed('geo_refused'),
    });
    expect(blockOf(blocks, 'doc:s-doc').steps).toEqual([
      { state: 'done', text: copy.documentRead(3) },
    ]);
    const failed = runBlocks(
      feed({
        run: run(),
        steps: [step('doc:s-doc', 'read', 'document_read', 'failed', { failure: 'read_failed' })],
      }),
      sources,
      competitors,
    );
    expect(blockOf(failed, 'doc:s-doc').steps).toEqual([
      { state: 'failed', text: copy.DOCUMENT_NOT_READ },
    ]);
    const already = runBlocks(
      feed({
        run: run(),
        steps: [
          step('doc:s-doc', 'read', 'already_read', 'done', {
            readAt: '2026-11-29T12:00:00.000Z',
          }),
        ],
      }),
      sources,
      competitors,
    );
    expect(blockOf(already, 'doc:s-doc').steps).toEqual([
      { state: 'done', text: 'Already read on 29 Nov 2026' },
    ]);
  });

  it('a complete scan_applied is a summary computed from its numbers; unknown parts are left out', () => {
    const s = step('competitor:c-2', 'read', 'scan_applied', 'done', {
      complete: true,
      read: 28,
      unchanged: 0,
      kept: 9,
      outOfScopeKnown: false,
    });
    const blocks = runBlocks(feed({ run: run(), steps: [s] }), sources, competitors);
    const last = blockOf(blocks, 'competitor:c-2').steps.at(-1);
    expect(last).toEqual({
      state: 'done',
      text: 'Read 28 promotion pages · 28 read this time: 9 with casino or live casino offers, 19 without',
    });
    expect(last?.text).not.toMatch(/other products|none of your products/);
  });

  it('a summary counts unchanged pages apart, and names promotions left out when known', () => {
    const s = step('competitor:c-2', 'read', 'scan_applied', 'done', {
      complete: true,
      read: 10,
      unchanged: 4,
      kept: 5,
      outOfScopeKnown: true,
      outOfScope: 3,
    });
    const blocks = runBlocks(feed({ run: run(), steps: [s] }), sources, competitors);
    expect(blockOf(blocks, 'competitor:c-2').steps.at(-1)?.text).toBe(
      [copy.itemSummary(10, 6, 5), copy.unchangedPart(4), copy.outOfScopePart(3)].join(' · '),
    );
  });

  it('a summary of unchanged pages only makes no claim about offers: no page was read this time', () => {
    const s = step('competitor:c-2', 'read', 'scan_applied', 'done', {
      complete: true,
      read: 4,
      unchanged: 4,
      kept: 0,
      outOfScopeKnown: true,
      outOfScope: 0,
    });
    const blocks = runBlocks(feed({ run: run(), steps: [s] }), sources, competitors);
    const text = blockOf(blocks, 'competitor:c-2').steps.at(-1)?.text;
    expect(text).toBe('Read 4 promotion pages · 4 unchanged since the last scan');
    expect(text).not.toMatch(/\b0 with|casino/);
  });

  it('an incomplete scan_applied reads "Partly read" and is never a tick', () => {
    const s = step('competitor:c-2', 'read', 'scan_applied', 'done', {
      complete: false,
      read: 3,
      unchanged: 0,
      kept: 1,
      outOfScopeKnown: false,
    });
    const blocks = runBlocks(feed({ run: run(), steps: [s] }), sources, competitors);
    const last = blockOf(blocks, 'competitor:c-2').steps.at(-1);
    expect(last?.state).toBe('partial');
    expect(last?.text.startsWith('Partly read — ')).toBe(true);
  });

  it('learning: recon lines, the last in progress while learning, then the outcome', () => {
    const lines = [
      step('competitor:c-1', 'learn', 'recon_line', 'done', { text: 'Opened vbet.am/promotions' }),
      step('competitor:c-1', 'learn', 'recon_line', 'done', {
        text: "Skipped Poker — you don't run it",
      }),
      step('competitor:c-1', 'learn', 'recon_line', 'done', { text: 'Found 12 promotions' }),
    ];
    const learning = runBlocks(
      feed({ run: run({ status: 'learning' }), steps: lines }),
      sources,
      competitors,
    );
    expect(blockOf(learning, 'competitor:c-1').steps).toEqual([
      { state: 'done', text: 'Opened vbet.am/promotions' },
      { state: 'skipped', text: "Skipped Poker — you don't run it" },
      { state: 'in_progress', text: 'Found 12 promotions' },
    ]);
    const learned = runBlocks(
      feed({
        run: run({ status: 'learning' }),
        steps: [
          ...lines,
          step('competitor:c-1', 'learn', 'learn_outcome', 'done', { kind: 'learned' }),
        ],
      }),
      sources,
      competitors,
    );
    expect(blockOf(learned, 'competitor:c-1').steps).toEqual([
      { state: 'done', text: 'Opened vbet.am/promotions' },
      { state: 'skipped', text: "Skipped Poker — you don't run it" },
      { state: 'done', text: 'Found 12 promotions' },
      { state: 'done', text: copy.LEARNED },
      { state: 'waiting', text: copy.READ_WAITING },
    ]);
  });

  it('a failed learning shows the stored plain reason once; an unknown stored text is generic', () => {
    const reason = copy.failureText('login_required');
    const steps = [
      step('competitor:c-1', 'learn', 'recon_line', 'done', { text: 'Opened vbet.am/promotions' }),
      step('competitor:c-1', 'learn', 'recon_line', 'done', { text: reason }),
      step('competitor:c-1', 'learn', 'learn_outcome', 'failed', { kind: 'failed', reason }),
    ];
    const blocks = runBlocks(feed({ run: run({ status: 'queued' }), steps }), sources, competitors);
    expect(blockOf(blocks, 'competitor:c-1').steps.slice(0, 2)).toEqual([
      { state: 'done', text: 'Opened vbet.am/promotions' },
      { state: 'failed', text: copy.notLearned(reason) },
    ]);
    const odd = runBlocks(
      feed({
        run: run({ status: 'queued' }),
        steps: [
          step('competitor:c-1', 'learn', 'learn_outcome', 'failed', {
            kind: 'failed',
            reason: 'TypeError: x is undefined',
          }),
        ],
      }),
      sources,
      competitors,
    );
    expect(blockOf(odd, 'competitor:c-1').steps[0]).toEqual({
      state: 'failed',
      text: copy.notLearned(copy.failureText('something new')),
    });
  });

  it('a learning skipped without the extension says so', () => {
    const steps = [
      step('own-website', 'learn', 'learn_outcome', 'skipped', {
        kind: 'skipped',
        reason: 'needs_extension',
      }),
    ];
    const blocks = runBlocks(feed({ run: run({ status: 'queued' }), steps }), sources, competitors);
    expect(blockOf(blocks, 'own-website').steps[0]).toEqual({
      state: 'skipped',
      text: copy.NEEDS_EXTENSION_SKIP,
    });
  });

  it('an ended run: an item that never got a step is not read, never waiting and never done', () => {
    const blocks = runBlocks(
      feed({ run: run({ status: 'stopped', endReason: 'stopped_by_you' }) }),
      sources,
      competitors,
    );
    expect(blockOf(blocks, 'doc:s-doc').steps).toEqual([
      { state: 'skipped', text: copy.NOT_READ_RUN_ENDED },
    ]);
    expect(blockOf(blocks, 'compliance').steps).toEqual([
      { state: 'skipped', text: copy.NOT_CHECKED_RUN_ENDED },
    ]);
  });

  it("a dead worker's run: a page left in progress is not read, and the source is not finished", () => {
    const open = step('competitor:c-2', 'read', 'item_started', 'in_progress', {
      index: 4,
      total: 12,
      name: 'Weekly cashback',
    });
    const listed = step('competitor:c-2', 'read', 'list_read', 'done', { listId: 'c', count: 12 });
    for (const ended of [
      run({ status: 'failed', endReason: 'worker_stopped' }),
      run({ status: 'stopped', endReason: 'stopped_by_you' }),
    ]) {
      const blocks = runBlocks(feed({ run: ended, steps: [listed, open] }), sources, competitors);
      const steps = blockOf(blocks, 'competitor:c-2').steps;
      expect(steps.some((s) => s.state === 'in_progress')).toBe(false);
      expect(steps).toContainEqual({
        state: 'skipped',
        text: copy.itemHalted(4, 12, 'Weekly cashback'),
      });
      expect(steps.at(-1)).toEqual({ state: 'skipped', text: copy.NOT_FINISHED_RUN_ENDED });
    }
    // While the run is active the same step is in progress, and no end line is added.
    const live = runBlocks(feed({ run: run(), steps: [listed, open] }), sources, competitors);
    expect(blockOf(live, 'competitor:c-2').steps.at(-1)).toEqual({
      state: 'in_progress',
      text: copy.readingItem(4, 12, 'Weekly cashback'),
    });
  });

  it('a source that finished (summary stored) gets no end line on an ended run', () => {
    const applied = step('competitor:c-2', 'read', 'scan_applied', 'done', {
      complete: false,
      read: 1,
      unchanged: 0,
      kept: 1,
      outOfScopeKnown: false,
    });
    const blocks = runBlocks(
      feed({ run: run({ status: 'stopped', endReason: 'stopped_by_you' }), steps: [applied] }),
      sources,
      competitors,
    );
    expect(blockOf(blocks, 'competitor:c-2').steps.at(-1)?.state).toBe('partial');
  });

  it('a source no longer in the setup keeps its block, labelled so', () => {
    const blocks = runBlocks(feed({ run: run() }), [], []);
    expect(blockOf(blocks, 'doc:s-doc').label).toBe(copy.REMOVED_SOURCE);
    expect(blockOf(blocks, 'competitor:c-1').label).toBe(copy.REMOVED_SOURCE);
  });

  it('an unknown step kind or failure code renders a generic line, never the code', () => {
    const steps = [
      step('competitor:c-2', 'read', 'brand_new_kind', 'failed', { failure: 'weird_code' }),
      step('competitor:c-2', 'read', 'source_failed', 'failed', { failure: 'internal' }),
      step('competitor:c-2', 'read', 'list_failed', 'failed', { listId: 'x', failure: 'zzz' }),
    ];
    const blocks = runBlocks(feed({ run: run(), steps }), sources, competitors);
    const texts = blockOf(blocks, 'competitor:c-2').steps.map((s) => s.text);
    expect(texts).toContain(copy.SOURCE_FAILED);
    expect(texts).toContain(copy.listFailed('other'));
    expect(texts.join(' ')).not.toMatch(/weird_code|brand_new_kind|zzz|internal/);
  });
});

describe('runHeader (spec §6.4)', () => {
  it('header shows $0.00 for a run that spent nothing and — for the month with no run ever', () => {
    const h = runHeader(feed({ run: run() }));
    expect(h.spend).toBe('$0.00 of $5 this run');
    expect(h.month).toBe('$0.00 of $10 this month');
    expect(h.calls).toBe('0 of 150 calls');
    // No run ever: no amount at all, so the page draws the dash (HistoricValue), never a zero.
    // The rendered dash is pinned in capture-view.unit.test.tsx (empty view and dialog).
    expect(runHeader(feed())).toEqual({ state: '' });
  });

  it('money in dollars with two decimals; the state in words', () => {
    const h = runHeader(feed({ run: run({ spentUsd: 0.8431, modelCalls: 41 }), monthSpent: 3.1 }));
    expect(h).toEqual({
      state: copy.RUN_STATE.running,
      spend: '$0.84 of $5 this run',
      month: '$3.10 of $10 this month',
      calls: '41 of 150 calls',
    });
  });

  it('a queued run without a worker says it waits for the worker', () => {
    expect(runHeader(feed({ run: run({ status: 'queued' }), workerRunning: false })).state).toBe(
      copy.WAITING_FOR_WORKER,
    );
  });

  it('the month line of an ended run uses the month limit set now; a running run keeps its own', () => {
    const ended = feed({ run: run({ status: 'stopped', endReason: 'run_limit' }), monthSpent: 3 });
    expect(runHeader(ended, 30)).toMatchObject({
      spend: '$0.00 of $5 this run',
      month: '$3.00 of $30 this month',
    });
    const running = feed({ run: run(), monthSpent: 3 });
    expect(runHeader(running, 30).month).toBe('$3.00 of $10 this month');
  });

  it('an ended run states how it ended', () => {
    expect(runHeader(feed({ run: run({ status: 'done' }) })).state).toBe(copy.RUN_DONE);
    expect(runHeader(feed({ run: run({ status: 'stopped', endReason: 'run_limit' }) })).state).toBe(
      'Stopped before the $5 spending limit for one scan could be passed',
    );
    expect(
      runHeader(feed({ run: run({ status: 'failed', endReason: 'worker_stopped' }) })).state,
    ).toBe('The scan stopped unexpectedly');
  });
});

describe('stop notice (§7a: an unfinished scan says why, what was left, what to do)', () => {
  it('run limit: names the limit and the spend in plain words; says how to read the rest', () => {
    const n = copy.stopNotice('run_limit', limits, 3);
    expect(n.tone).toBe('warning');
    expect(n.title).toBe(copy.STOP_TITLE);
    expect(n.why).toBe(
      'This scan had a spending limit of $5. It used $3.00 and stopped before the next step, because that step could have gone over the limit.',
    );
    expect(n.next).toBe(copy.RUN_AGAIN);
  });

  it('every early end has plain words; stopping it yourself is info, not a warning', () => {
    expect(copy.stopNotice('stopped_by_you', limits, 0)).toMatchObject({
      tone: 'info',
      title: copy.STOP_TITLE_BY_YOU,
    });
    expect(copy.stopNotice('month_limit', limits, 1).why).toContain('$10');
    expect(copy.stopNotice('call_limit', limits, 1).why).toContain('150');
    for (const code of ['no_credit', 'worker_stopped', 'weird_code']) {
      const n = copy.stopNotice(code, limits, 1);
      expect(n.tone).toBe('warning');
      expect(JSON.stringify(n)).not.toContain(code);
    }
  });

  it('the notice is for any user: no setup files, commands or vendor accounts', () => {
    for (const code of [
      'stopped_by_you',
      'run_limit',
      'month_limit',
      'call_limit',
      'no_credit',
      'worker_stopped',
      undefined,
    ]) {
      const words = JSON.stringify(copy.stopNotice(code, limits, 1));
      for (const tech of ['.env', 'pnpm', 'BETPROMO_', 'worker', 'API', 'Anthropic', 'Claude']) {
        expect(words).not.toContain(tech);
      }
    }
  });

  it('unfinished: cut-off and never-reached items; a source that finished on its own is not listed', () => {
    const items: RunRow['items'] = [
      { key: 'own-website', learn: false },
      { key: 'competitor:c-1', learn: false },
      { key: 'competitor:c-2', learn: false },
      { key: 'compliance', learn: false },
      { key: 'comparison', learn: false },
    ];
    const steps = [
      // Own website: finished, some pages not readable — not the stop's doing.
      step('own-website', 'read', 'scan_applied', 'done', { complete: false, read: 28, kept: 15 }),
      // c-1: halted in the middle, then its summary.
      step('competitor:c-1', 'read', 'item_started', 'skipped', { end: 'halted' }),
      step('competitor:c-1', 'read', 'halted', 'skipped', { reason: 'run_limit' }),
      step('competitor:c-1', 'read', 'scan_applied', 'done', { complete: false }),
      // c-2: never reached. Checks: skipped because the run ended.
      step('compliance', 'check', 'compliance', 'skipped', { reason: 'run_ended' }),
      step('comparison', 'check', 'comparison', 'skipped', { reason: 'run_ended' }),
    ];
    const ended = feed({
      run: run({ status: 'stopped', endReason: 'run_limit', items }),
      steps,
    });
    expect([...unfinishedKeys(ended)]).toEqual([
      'competitor:c-1',
      'competitor:c-2',
      'compliance',
      'comparison',
    ]);
  });

  it('a check skipped for its own reason (no rules) is not unfinished', () => {
    const items: RunRow['items'] = [{ key: 'compliance', learn: false }];
    const steps = [
      step('compliance', 'check', 'compliance', 'skipped', { reason: 'no_active_rules' }),
    ];
    expect(
      unfinishedKeys(
        feed({ run: run({ status: 'stopped', endReason: 'run_limit', items }), steps }),
      ).size,
    ).toBe(0);
  });

  it('nothing is unfinished for a finished, active or absent run', () => {
    expect(unfinishedKeys(feed()).size).toBe(0);
    expect(unfinishedKeys(feed({ run: run({ status: 'running' }) })).size).toBe(0);
    expect(unfinishedKeys(feed({ run: run({ status: 'done' }) })).size).toBe(0);
  });
});

describe('reading progress (owner requests 2026-12-01)', () => {
  it('finished promotion lines are foldable; failed, running and other lines are not', () => {
    const steps = [
      step('competitor:c-2', 'read', 'list_read', 'done', { count: 3 }),
      step('competitor:c-2', 'read', 'item_started', 'done', {
        index: 1,
        total: 3,
        end: 'item_parsed',
        kept: 1,
      }),
      step('competitor:c-2', 'read', 'item_started', 'failed', {
        index: 2,
        total: 3,
        end: 'item_failed',
        failure: 'not_sure',
      }),
      step('competitor:c-2', 'read', 'item_started', 'in_progress', { index: 3, total: 3 }),
    ];
    const b = blockOf(
      runBlocks(feed({ run: run(), steps }), sources, competitors),
      'competitor:c-2',
    );
    // Line 0 is "already learned", 1 the list, 2 the finished page.
    expect([...(b.foldable ?? [])]).toEqual([2]);
    expect(b.steps[3]).toEqual({
      state: 'failed',
      text: copy.itemFailed(2, 3, undefined, 'not_sure'),
    });
  });

  it('runProgress: the latest page in progress of an active run, else nothing', () => {
    const steps = [
      step('own-website', 'read', 'item_started', 'done', {
        index: 1,
        total: 5,
        end: 'item_parsed',
        kept: 1,
      }),
      step('own-website', 'read', 'item_started', 'in_progress', { index: 2, total: 5 }),
    ];
    expect(runProgress(feed({ run: run(), steps }))).toEqual({
      key: 'own-website',
      index: 2,
      total: 5,
    });
    expect(runProgress(feed({ run: run({ status: 'stopped' }), steps }))).toBeUndefined();
    expect(runProgress(feed({ run: run(), steps: steps.slice(0, 1) }))).toBeUndefined();
  });

  it('elapsedText: minutes and seconds, hours when needed, nothing without a start', () => {
    const start = '2026-11-30T10:00:00.000Z';
    expect(elapsedText(start, Date.parse('2026-11-30T10:00:07.000Z'))).toBe('0:07');
    expect(elapsedText(start, Date.parse('2026-11-30T10:12:30.000Z'))).toBe('12:30');
    expect(elapsedText(start, Date.parse('2026-11-30T11:02:05.000Z'))).toBe('1:02:05');
    expect(elapsedText(undefined, 0)).toBeUndefined();
  });
});

describe('earlierRuns', () => {
  it('the recent runs minus the one shown above, at most 5', () => {
    const recent = [7, 6, 5, 4, 3, 2].map((id) => run({ id, status: 'done' }));
    expect(
      earlierRuns(feed({ run: run({ id: 7, status: 'done' }), recent })).map((r) => r.id),
    ).toEqual([6, 5, 4, 3, 2]);
    expect(
      earlierRuns(feed({ run: run({ id: 8 }), recent: recent.slice(1) })).map((r) => r.id),
    ).toEqual([6, 5, 4, 3, 2]);
  });
});

describe('polling helpers', () => {
  const a = step('own-website', 'read', 'list_read', 'done', {}, 10);
  const b = step('own-website', 'read', 'item_started', 'in_progress', {}, 11);
  const c = step('own-website', 'read', 'item_started', 'done', {}, 12);

  it('the cursor goes back to the oldest step still in progress (the worker updates it in place)', () => {
    expect(feedCursor([])).toBe(0);
    expect(feedCursor([a, b, c])).toBe(10);
    expect(feedCursor([a, c])).toBe(12);
  });

  it('merging replaces a step by id and keeps id order', () => {
    const ended: StepRow = { ...b, state: 'done' };
    expect(mergeSteps([a, b], [ended, c])).toEqual([a, ended, c]);
  });
});

/** Strips money amounts: a "$5" is a limit the owner set, not machinery. */
const withoutMoney = (text: string): string => text.replace(/\$\d+(?:\.\d{2})?/g, '');

describe('S10f copy (spec §6, §8)', () => {
  it('the owner-approved lines are verbatim', () => {
    expect(copy.SCAN_TITLE).toBe('Scan');
    expect(copy.RUN_SCAN).toBe('Run scan');
    expect(copy.RUN_NEW_SCAN).toBe('Run new scan');
    expect(copy.START_SCAN).toBe('Start scan');
    expect(copy.LEARNING_NEEDS_PAGE).toBe('Learning needs this page open. Reading does not.');
    expect(copy.WORKER_NOT_RUNNING).toBe(
      'Scanning is not available right now. Please try again later.',
    );
    expect(copy.WAITING_FOR_WORKER).toBe('Waiting to start — scanning is not available right now.');
    expect(copy.ALREADY_RUNNING).toBe('A scan is already running');
    expect(copy.NOT_IN_SETUP).toBe('No longer in your setup');
    expect(copy.NO_ACTIVE_RULES).toBe('Not checked — no active rules yet');
    expect(copy.NEEDS_EXTENSION_SKIP).toBe('Skipped — needs the extension');
    // The guard stops BEFORE a call that could pass a money limit: never "was reached".
    expect(copy.endReason('run_limit', limits)).toBe(
      'Stopped before the $5 spending limit for one scan could be passed',
    );
    expect(copy.endReason('month_limit', limits)).toBe(
      'Stopped before the $10 spending limit for this month could be passed',
    );
    expect(copy.skipText('month_limit', limits)).toBe(
      'Not read — the scan stopped before the $10 spending limit for this month could be passed',
    );
    expect(copy.endReason('call_limit', limits)).toBe(
      'Stopped — the limit of 150 AI calls was reached',
    );
    expect(copy.endReason('no_credit', limits)).toBe('Stopped — a problem on our side');
    expect(copy.endReason('stopped_by_you', limits)).toBe('Stopped by you');
    expect(copy.endReason('worker_stopped', limits)).toBe('The scan stopped unexpectedly');
    expect(copy.listRead(12)).toBe('List read — 12 promotions');
    expect(copy.listRead(25, { inProducts: 8, unmarked: 4 })).toBe(
      'List read — 25 promotions, 8 in your products, 4 not marked with a product',
    );
    expect(copy.listRead(25, { inProducts: 8, unmarked: 0 })).toBe(
      'List read — 25 promotions, 8 in your products',
    );
    // Every card in the operator's products: the total says it all.
    expect(copy.listRead(4, { inProducts: 4, unmarked: 0 })).toBe('List read — 4 promotions');
    expect(copy.readingItem(4, 12, 'Weekly cashback')).toBe(
      'Reading promotion 4 of 12: "Weekly cashback"',
    );
    expect(copy.readingItem(4, 12)).toBe('Reading promotion 4 of 12');
    expect(copy.itemSummary(28, 19, 9)).toBe(
      'Read 28 promotion pages · 19 read this time: 9 with casino or live casino offers, 10 without',
    );
    expect(copy.itemSummary(4, 0, 0)).toBe('Read 4 promotion pages');
    expect(copy.itemNoneOfYours(2, 5, 'Spin week')).toBe(
      'Read promotion 2 of 5: "Spin week" — none of your products',
    );
    expect(copy.itemNoneRead(2, 5, 'Spin week')).toBe(
      'Read promotion 2 of 5: "Spin week" — no promotion of your products was read from this page',
    );
    expect(copy.spendLine(5, 3.1, 10)).toBe(
      'This run may spend up to $5. This month: $3.10 of $10.',
    );
    expect(copy.complianceChecked(3)).toBe('Checked 3 of your promotions — open Compliance');
    expect(copy.COMPARISON_UPDATED).toBe('Comparison updated — open Comparison and gaps');
  });

  it('an unknown end code is a generic line, never the code', () => {
    expect(copy.endReason('zzz_new', limits)).toBe(copy.RUN_ENDED);
    expect(copy.refusalText('zzz_new', limits)).not.toContain('zzz_new');
  });

  it('a stored learning failure is shown only when it is one of the plain reasons', () => {
    for (const reason of ['no_tab', 'login_required', 'lost_run', 'led_to:leovegas.se']) {
      expect(copy.storedFailure(copy.failureText(reason))).toBe(copy.failureText(reason));
    }
    expect(copy.storedFailure('Error: ECONNRESET at socket')).toBe(
      copy.failureText('something new'),
    );
    expect(
      copy.storedFailure('This address leads to <b>. Add that site as the competitor instead.'),
    ).toBe(copy.failureText('something new'));
  });

  /** Every line the run log, the header, the dialog and the history can show. */
  function everyLine(): string[] {
    const out: string[] = [];
    const add = (v: unknown): void => {
      if (typeof v === 'string') out.push(v);
      else if (Array.isArray(v)) v.forEach(add);
      else if (v !== null && typeof v === 'object') Object.values(v).forEach(add);
    };
    // LOST_RUN is a reason code the page reports, never shown: failureText words it.
    Object.entries(copy).forEach(([name, v]) => {
      if (name !== 'LOST_RUN') add(v);
    });
    const codes = [
      'stopped_by_you',
      'run_limit',
      'month_limit',
      'call_limit',
      'no_credit',
      'worker_stopped',
      'not_learned',
      'learning_failed',
      'needs_extension',
      'not_in_setup',
      'busy',
      'run_ended',
      'no_active_rules',
      'no_own_promotions',
      'no_competitor_promotions',
      'already_running',
      'worker_not_running',
      'zzz',
    ];
    for (const code of codes) {
      out.push(copy.endReason(code, limits), copy.skipText(code, limits));
      out.push(copy.refusalText(code, limits), copy.checkSkipText(code));
    }
    for (const f of ['blocked', 'geo_refused', 'timeout', 'layout_changed', 'other', 'zzz']) {
      out.push(copy.listFailed(f));
    }
    for (const name of [undefined, 'Weekly cashback']) {
      out.push(
        copy.readingItem(4, 12, name),
        copy.itemRead(4, 12, name),
        copy.itemNoneOfYours(4, 12, name),
        copy.itemNoneRead(4, 12, name),
        copy.itemUnchanged(4, 12, name),
        copy.itemHalted(4, 12, name),
      );
      for (const f of ['unreadable', 'redirected', 'parse_failed', 'not_sure', 'internal', 'zzz']) {
        out.push(copy.itemFailed(4, 12, name, f));
      }
    }
    out.push(
      copy.listRead(1),
      copy.listRead(12),
      copy.listRead(25, { inProducts: 8, unmarked: 4 }),
      copy.itemSummary(28, 19, 9),
      copy.itemSummary(4, 0, 0),
      copy.unchangedPart(4),
      copy.outOfScopePart(3),
      copy.partlyRead(copy.itemSummary(3, 3, 1)),
      copy.documentRead(1),
      copy.documentRead(3),
      copy.alreadyRead('29 Nov 2026'),
      copy.complianceChecked(1),
      copy.complianceChecked(3),
      copy.runSpend(0.84, 5),
      copy.monthSpend(3.1, 10),
      copy.callsLine(41, 150),
      copy.limitsLine(limits),
      copy.spendLine(5, 3.1, 10),
      copy.runMaySpend(5),
      copy.earlierRunLine('30 Nov 2026', copy.RUN_DONE, 0.84),
      copy.storedFailure('x'),
    );
    const blocks = [
      ...runBlocks(feed(), sources, competitors),
      ...runBlocks(feed({ run: run({ status: 'learning' }) }), sources, competitors),
      ...runBlocks(feed({ run: run({ status: 'failed' }) }), sources, competitors),
    ];
    for (const b of blocks) out.push(b.label, ...b.steps.map((s) => s.text));
    const h = runHeader(feed({ run: run({ status: 'queued' }), workerRunning: false }));
    out.push(h.state, h.spend ?? '', h.month ?? '', h.calls ?? '');
    return out;
  }

  const lines = everyLine();

  it('reads every line (not vacuous)', () => {
    expect(lines.length).toBeGreaterThan(120);
    expect(lines).toContain(copy.RUN_NEW_SCAN);
  });

  it.each(lines)('"%s" makes no timing promise', (line) => {
    expect(forbiddenClaimsIn(line)).toEqual([]);
  });

  it.each(lines)('"%s" shows no machinery', (line) => {
    expect(LOG_FORBIDDEN.test(withoutMoney(line))).toBe(false);
    expect(line).not.toMatch(/undefined|NaN|\b[a-z]+_[a-z_]+\b/);
  });
});

describe('runBlocks: reading a page again (owner request 2026-12-03)', () => {
  const failedPage = (index: number, name: string, id?: number): StepRow =>
    step(
      'own-website',
      'read',
      'item_started',
      'failed',
      { index, total: 30, name, end: 'item_failed', failure: 'not_sure' },
      id,
    );
  const fullRun = run({
    id: 8,
    status: 'done',
    items: [
      { key: 'own-website', learn: false },
      { key: 'compliance', learn: false },
      { key: 'comparison', learn: false },
    ],
  });
  const notRead = {
    run: 8,
    pages: [
      { itemKey: 'own-website', index: 1, total: 30, name: 'Ultra', failure: 'not_sure' },
      { itemKey: 'own-website', index: 10, total: 30, name: 'Wheel', failure: 'not_sure' },
    ],
  } as const;

  it('a full run: each page still not read has a button; a page read has none', () => {
    const blocks = runBlocks(
      feed({
        run: fullRun,
        notRead,
        steps: [
          failedPage(1, 'Ultra'),
          step('own-website', 'read', 'item_started', 'done', {
            index: 2,
            total: 30,
            name: 'Box',
            end: 'item_parsed',
            kept: 1,
          }),
          failedPage(10, 'Wheel'),
        ],
      }),
      sources,
      competitors,
    );
    const lines = blockOf(blocks, 'own-website').steps;
    // (The fourth line says the source did not finish: no summary step in this feed.)
    expect(lines.slice(0, 3).map((l) => l.readAgain?.index)).toEqual([1, undefined, 10]);
    expect(lines[0]?.readAgain).toEqual({
      run: 8,
      itemKey: 'own-website',
      index: 1,
      name: 'Ultra',
      disabled: false,
    });
  });

  it('a button is disabled while a run is active', () => {
    const blocks = runBlocks(
      feed({ run: { ...fullRun, status: 'running' }, notRead, steps: [failedPage(1, 'Ultra')] }),
      sources,
      competitors,
    );
    expect(blockOf(blocks, 'own-website').steps[0]?.readAgain?.disabled).toBe(true);
  });

  it('a read-again run shows the page read now and the full run pages still not read', () => {
    const again = run({
      id: 9,
      status: 'done',
      items: [
        { key: 'own-website', learn: false, retry: { of: 8, index: 10 } },
        { key: 'compliance', learn: false },
        { key: 'comparison', learn: false },
      ],
    });
    const blocks = runBlocks(
      feed({
        run: again,
        // Page 10 was read by this run, so only page 1 is still not read.
        notRead: { run: 8, pages: [notRead.pages[0]] },
        steps: [
          // The read-again run numbers the page in its own plan; the line keeps the full run's.
          step('own-website', 'read', 'item_started', 'done', {
            index: 11,
            total: 31,
            name: 'Wheel',
            end: 'item_parsed',
            kept: 1,
          }),
          step('own-website', 'read', 'scan_applied', 'done', {
            complete: false,
            read: 1,
            unchanged: 0,
            kept: 1,
            outOfScopeKnown: true,
            outOfScope: 0,
          }),
        ],
      }),
      sources,
      competitors,
    );
    const lines = blockOf(blocks, 'own-website').steps;
    expect(lines[0]).toEqual({
      state: 'failed',
      text: copy.itemFailed(1, 30, 'Ultra', 'not_sure'),
      readAgain: { run: 8, itemKey: 'own-website', index: 1, name: 'Ultra', disabled: false },
    });
    expect(lines[1]).toEqual({ state: 'done', text: copy.itemRead(10, 31, 'Wheel') });
    // One page read on purpose is not "Partly read".
    expect(lines[2]?.state).toBe('done');
  });

  it('a page read again that fails again keeps its button and the full run numbering', () => {
    const again = run({
      id: 9,
      status: 'done',
      items: [{ key: 'own-website', learn: false, retry: { of: 8, index: 10 } }],
    });
    const blocks = runBlocks(
      feed({
        run: again,
        notRead: { run: 8, pages: [notRead.pages[1]] },
        steps: [
          step('own-website', 'read', 'item_started', 'failed', {
            index: 0,
            end: 'item_failed',
            failure: 'not_listed',
          }),
        ],
      }),
      sources,
      competitors,
    );
    expect(blockOf(blocks, 'own-website').steps[0]).toEqual({
      state: 'failed',
      text: copy.itemFailed(10, 30, 'Wheel', 'not_listed'),
      readAgain: { run: 8, itemKey: 'own-website', index: 10, name: 'Wheel', disabled: false },
    });
  });
});
