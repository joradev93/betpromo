import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppMessage, ExtensionReply } from '../../../../../extension/src/messages.ts';
import type { LearnOutcome, LearnSite } from '@/data/manual-scan.ts';
import type { Bridge } from '@/lib/extension-bridge.ts';
import type { ItemKey, RunRow, StepRow } from '../../../../../worker/src/manual/store.ts';
import type { LearningLoopDeps, StoredLive } from './learning-loop.ts';
import { LOST_RUN } from './copy.ts';
import { startLearningLoop } from './learning-loop.ts';

const SITES: LearnSite[] = [
  { key: 'competitor:c-a', url: 'https://a.com/promos', domain: 'a.com' },
  { key: 'competitor:c-b', url: 'https://b.com/promos', domain: 'b.com' },
];

const learningRun = (over: Partial<RunRow> = {}): RunRow => ({
  id: 5,
  status: 'learning',
  createdAt: '2026-11-30T10:00:00.000Z',
  stopRequested: false,
  limits: { runUsd: 5, monthUsd: 10, modelCalls: 150 },
  spentUsd: 0,
  modelCalls: 0,
  items: [
    { key: 'competitor:c-a', learn: true },
    { key: 'competitor:c-b', learn: true },
    { key: 'compliance', learn: false },
  ],
  ...over,
});

type StatusAnswer = ExtensionReply | undefined | 'hang';

/** A stand-in for the extension: answers pings, starts runs, reports their status. */
class FakeExtension implements Bridge {
  installed = true;
  started: string[] = [];
  status: StatusAnswer = { type: 'recon_status', state: 'running', log: ['Opened'] };
  send(message: AppMessage): Promise<ExtensionReply | undefined> {
    if (message.type === 'ping') {
      return Promise.resolve(this.installed ? { type: 'pong', version: '1' } : undefined);
    }
    if (!this.installed) return Promise.resolve(undefined);
    if (message.type === 'recon') {
      this.started.push(message.url);
      return Promise.resolve({ type: 'recon_started', run_id: `r-${String(this.started.length)}` });
    }
    if (message.type === 'recon_status') {
      const answer = this.status;
      return answer === 'hang' ? new Promise(() => undefined) : Promise.resolve(answer);
    }
    return Promise.resolve(undefined);
  }
}

interface Calls {
  progress: [ItemKey, string[]][];
  outcomes: [ItemKey, LearnOutcome][];
}

function harness(opts: { stored?: StoredLive } = {}) {
  const ext = new FakeExtension();
  const calls: Calls = { progress: [], outcomes: [] };
  let stored = opts.stored;
  const state = {
    run: learningRun(),
    steps: [] as StepRow[],
    stopping: false,
    driver: true,
    failOutcome: 0,
  };
  const deps: LearningLoopDeps = {
    runId: 5,
    tab: 'tab-1',
    bridge: ext,
    origin: 'http://localhost:3100',
    current: () => ({
      run: state.run,
      steps: state.steps,
      sites: SITES,
      products: ['casino'],
      stopping: state.stopping,
    }),
    progress: (_run, key, _tab, lines) => {
      calls.progress.push([key, lines]);
      return Promise.resolve({ driver: state.driver });
    },
    outcome: (_run, key, _tab, outcome) => {
      calls.outcomes.push([key, outcome]);
      if (state.failOutcome > 0) {
        state.failOutcome -= 1;
        return Promise.reject(new Error('network'));
      }
      return Promise.resolve();
    },
    storage: {
      read: () => stored,
      write: (live) => {
        stored = live;
      },
    },
    onError: () => undefined,
  };
  return { ext, calls, state, deps, stored: () => stored };
}

/** Lets the loop run `seconds` ticks (one per second), settling its promises. */
const seconds = async (n: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(n * 1000);
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('startLearningLoop (S10f spec §6.2)', () => {
  it('claims the lease, then starts the first site still to learn, once', async () => {
    const h = harness();
    const stop = startLearningLoop(h.deps);
    await seconds(3);
    stop();
    expect(h.ext.started).toEqual(['https://a.com/promos']);
    expect(h.calls.progress[0]).toEqual(['competitor:c-a', []]);
    expect(h.stored()).toMatchObject({ scanRunId: 5, key: 'competitor:c-a', runId: 'r-1' });
  });

  it('another tab holds the lease: nothing is started', async () => {
    const h = harness();
    h.state.driver = false;
    const stop = startLearningLoop(h.deps);
    await seconds(3);
    stop();
    expect(h.ext.started).toEqual([]);
  });

  it('a report that fails is retried alone: the same site is never opened again', async () => {
    const h = harness();
    h.state.failOutcome = 2;
    const stop = startLearningLoop(h.deps);
    await seconds(1); // started c-a
    h.ext.status = {
      type: 'recon_status',
      state: 'done',
      log: ['Opened', 'Found 3'],
      domain: 'a.com',
    };
    await seconds(1); // done → report fails
    expect(h.calls.outcomes).toEqual([['competitor:c-a', { kind: 'learned' }]]);
    // The site in hand stays remembered until its outcome is stored.
    expect(h.stored()).toMatchObject({ key: 'competitor:c-a' });
    await seconds(1); // retry fails again
    await seconds(1); // retry succeeds
    expect(h.calls.outcomes).toEqual([
      ['competitor:c-a', { kind: 'learned' }],
      ['competitor:c-a', { kind: 'learned' }],
      ['competitor:c-a', { kind: 'learned' }],
    ]);
    expect(h.ext.started).toEqual(['https://a.com/promos']);
    await seconds(1); // only now the next site
    stop();
    expect(h.ext.started).toEqual(['https://a.com/promos', 'https://b.com/promos']);
  });

  it('a failed start is reported as a failure, and a failing report does not start it again', async () => {
    const h = harness();
    h.state.failOutcome = 1;
    h.ext.send = (message) =>
      Promise.resolve(
        message.type === 'ping'
          ? { type: 'pong', version: '1' }
          : message.type === 'recon'
            ? { type: 'error', reason: 'no_tab' }
            : undefined,
      );
    let recons = 0;
    const send = h.ext.send.bind(h.ext);
    h.ext.send = (message) => {
      if (message.type === 'recon') recons += 1;
      return send(message);
    };
    const stop = startLearningLoop(h.deps);
    await seconds(2);
    stop();
    expect(recons).toBe(2); // c-a once, then c-b after c-a's report went through
    expect(h.calls.outcomes.slice(0, 2)).toEqual([
      ['competitor:c-a', { kind: 'failed', reason: 'no_tab' }],
      ['competitor:c-a', { kind: 'failed', reason: 'no_tab' }],
    ]);
  });

  it('Stop on this page: no site is started and nothing is reported', async () => {
    const h = harness();
    h.state.stopping = true;
    const stop = startLearningLoop(h.deps);
    await seconds(3);
    stop();
    expect(h.ext.started).toEqual([]);
    expect(h.calls.progress).toEqual([]);
    expect(h.calls.outcomes).toEqual([]);
  });

  it('Stop seen in the feed (stop requested, or the run no longer learning) starts nothing more', async () => {
    for (const run of [
      learningRun({ stopRequested: true }),
      learningRun({ status: 'stopped', endReason: 'stopped_by_you' }),
    ]) {
      const h = harness();
      const stop = startLearningLoop(h.deps);
      await seconds(1);
      expect(h.ext.started).toEqual(['https://a.com/promos']);
      h.state.run = run;
      h.ext.status = { type: 'recon_status', state: 'done', log: ['x'], domain: 'a.com' };
      await seconds(3);
      stop();
      expect(h.ext.started).toEqual(['https://a.com/promos']);
      expect(h.calls.outcomes).toEqual([]);
    }
  });

  it('the lease is renewed every tick while a site is learned, also on a missed status', async () => {
    const h = harness();
    const stop = startLearningLoop(h.deps);
    await seconds(1);
    h.ext.status = undefined; // the extension does not answer for the run
    h.calls.progress = [];
    await seconds(2);
    expect(
      h.calls.progress.filter(([, lines]) => lines.length === 0).length,
    ).toBeGreaterThanOrEqual(2);
    stop();
  });

  it('the lease is renewed while the extension is away and while a status call hangs', async () => {
    const h = harness();
    const stop = startLearningLoop(h.deps);
    await seconds(1);
    h.calls.progress = [];
    h.ext.installed = false;
    await seconds(2);
    expect(h.calls.progress.length).toBeGreaterThanOrEqual(2);
    h.ext.installed = true;
    h.ext.status = 'hang';
    h.calls.progress = [];
    await seconds(4); // one tick waits on the status call; the lease does not lapse
    expect(h.calls.progress.length).toBeGreaterThanOrEqual(4);
    stop();
    expect(h.ext.started).toEqual(['https://a.com/promos']);
  });

  it('no extension on the first ping: every site still to learn is skipped, once', async () => {
    const h = harness();
    h.ext.installed = false;
    const stop = startLearningLoop(h.deps);
    await seconds(3);
    stop();
    expect(h.calls.outcomes).toEqual([
      ['competitor:c-a', { kind: 'skipped', reason: 'needs_extension' }],
      ['competitor:c-b', { kind: 'skipped', reason: 'needs_extension' }],
    ]);
    expect(h.ext.started).toEqual([]);
  });

  it('a site stored for this run is resumed, not started again', async () => {
    const h = harness({
      stored: { scanRunId: 5, key: 'competitor:c-a', runId: 'r-old' },
    });
    const stop = startLearningLoop(h.deps);
    await seconds(2);
    stop();
    expect(h.ext.started).toEqual([]);
    expect(h.calls.progress).toContainEqual(['competitor:c-a', ['Opened']]);
  });

  it('a resumed site the extension lost track of is reported failed as a lost run, never opened again', async () => {
    const h = harness({
      stored: { scanRunId: 5, key: 'competitor:c-a', runId: 'r-old' },
    });
    // The extension restarted: it answers pings, but knows nothing of the stored run.
    h.ext.status = { type: 'error', reason: 'unknown' };
    const stop = startLearningLoop(h.deps);
    await seconds(6);
    stop();
    // One outcome for the resumed site: failed, as a lost run. (The next site starts after it.)
    expect(h.calls.outcomes.filter(([key]) => key === 'competitor:c-a')).toEqual([
      ['competitor:c-a', { kind: 'failed', reason: LOST_RUN }],
    ]);
    // Not restarted: that would open the competitor's site again unasked.
    expect(h.ext.started.filter((url) => url === 'https://a.com/promos')).toEqual([]);
    expect(h.stored()?.key).not.toBe('competitor:c-a');
  });
});
