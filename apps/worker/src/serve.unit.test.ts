/**
 * S10f §6.6: the `pnpm worker:serve` loop with injected store functions and timers. The heartbeat
 * runs on its own connection and timer for the whole life of the loop, also while a run executes
 * (a run takes minutes; the dead-worker check is 60 s).
 */
import type { ClientBase } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { RunDeps } from './manual/run.ts';
import type { RunRow } from './manual/store.ts';
import { fakeClock } from './pacer.ts';
import { EventEmitter } from 'node:events';
import type { ServeOps } from './serve.ts';
import { exitOnConnectionError, serveLoop } from './serve.ts';

const runClient = { name: 'run' } as unknown as ClientBase;
const beatClient = { name: 'beat' } as unknown as ClientBase;
const NOW = Date.UTC(2026, 10, 30, 10);

const RUN: RunRow = {
  id: 7,
  status: 'running',
  createdAt: new Date(NOW).toISOString(),
  stopRequested: false,
  limits: { runUsd: 5, monthUsd: 10, modelCalls: 150 },
  spentUsd: 0,
  modelCalls: 0,
  items: [],
};

/** Lets every pending promise callback run (a beat in flight ends). */
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

function harness(opts: {
  ticks: number;
  failClaimOnce?: boolean;
  abortInRun?: boolean;
  otherPid?: number;
  failClear?: boolean;
}) {
  const controller = new AbortController();
  const calls: string[] = [];
  let beat: (() => void) | undefined;
  let timerStopped = false;
  let ticks = 0;
  let claims = 0;
  const runDeps = { clock: fakeClock(NOW) } as unknown as RunDeps;
  const ops: ServeOps = {
    otherWorkerAlive: vi.fn(
      (client: ClientBase, worker: string, pid: number, _now: Date, withinMs: number) => {
        calls.push(
          `other:${(client as unknown as { name: string }).name}:${worker}:${String(pid)}:${String(withinMs)}`,
        );
        return Promise.resolve(opts.otherPid);
      },
    ),
    heartbeat: vi.fn((client: ClientBase, worker: string, pid: number) => {
      calls.push(`beat:${(client as unknown as { name: string }).name}:${worker}:${String(pid)}`);
      return Promise.resolve();
    }),
    clearHeartbeat: vi.fn((client: ClientBase, worker: string, pid: number) => {
      calls.push(`clear:${(client as unknown as { name: string }).name}:${worker}:${String(pid)}`);
      return opts.failClear === true
        ? Promise.reject(new Error('connection lost'))
        : Promise.resolve();
    }),
    failDeadRuns: vi.fn((client: ClientBase, _now: Date, deadAfterMs: number) => {
      calls.push(`dead:${(client as unknown as { name: string }).name}:${String(deadAfterMs)}`);
      return Promise.resolve(0);
    }),
    claimQueued: vi.fn((client: ClientBase, _now: Date, claimant: string) => {
      claims += 1;
      calls.push(`claim:${(client as unknown as { name: string }).name}:${claimant}`);
      if (opts.failClaimOnce === true && claims === 1) {
        return Promise.reject(new Error('database restarting'));
      }
      return Promise.resolve(claims === (opts.failClaimOnce === true ? 2 : 1) ? RUN : undefined);
    }),
    runManualScan: vi.fn(
      async (
        _client: ClientBase,
        _deps: RunDeps,
        run: RunRow,
        o: { claimant: string; stop?: AbortSignal },
      ) => {
        calls.push(`run:${String(run.id)}:${o.claimant}`);
        // The timer fires twice while the run executes (2 s apart): the worker stays alive.
        beat?.();
        await settled();
        beat?.();
        await settled();
        if (opts.abortInRun === true) controller.abort();
        calls.push(`run-end:${String(o.stop?.aborted === true)}`);
      },
    ),
  };
  const timers = {
    every: (ms: number, fn: () => void) => {
      calls.push(`timer:${String(ms)}`);
      beat = fn;
      return () => {
        timerStopped = true;
      };
    },
    sleep: (ms: number) => {
      calls.push(`sleep:${String(ms)}`);
      ticks += 1;
      beat?.();
      if (ticks >= opts.ticks) controller.abort();
      return Promise.resolve();
    },
  };
  const loop = (): Promise<{ refusedBy?: number }> =>
    serveLoop({
      client: runClient,
      beatClient,
      runDeps,
      worker: 'serve',
      pid: 42,
      tickMs: 2000,
      signal: controller.signal,
      ops,
      timers,
    });
  return { loop, calls, ops, timerStopped: () => timerStopped };
}

describe('serveLoop', () => {
  it('claims a queued run, beats every tick, fails dead runs', async () => {
    const h = harness({ ticks: 2 });
    expect(await h.loop()).toEqual({});
    expect(h.calls).toEqual([
      // Before anything else: no other live process of this worker name.
      'other:beat:serve:42:15000',
      'beat:beat:serve:42',
      'timer:2000',
      'dead:run:60000',
      'claim:run:serve:42',
      'run:7:serve:42',
      'beat:beat:serve:42',
      'beat:beat:serve:42',
      'run-end:false',
      // After a run the next claim comes at once; with nothing queued the loop waits one tick.
      'dead:run:60000',
      'claim:run:serve:42',
      'sleep:2000',
      'beat:beat:serve:42',
      'dead:run:60000',
      'claim:run:serve:42',
      'sleep:2000',
      'beat:beat:serve:42',
      // A clean stop removes this process's heartbeat row, on the beat's own connection.
      'clear:beat:serve:42',
    ]);
    expect(h.timerStopped()).toBe(true);
  });

  it('a heartbeat row that cannot be cleared is logged; the loop still ends', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const h = harness({ ticks: 1, failClear: true });
      expect(await h.loop()).toEqual({});
      expect(h.calls.at(-1)).toBe('clear:beat:serve:42');
      expect(error).toHaveBeenCalledWith(
        'worker:serve: could not clear the heartbeat',
        expect.any(Error),
      );
    } finally {
      error.mockRestore();
    }
  });

  it('Ctrl+C during a run reaches the run as its stop signal, and the loop ends after it', async () => {
    const h = harness({ ticks: 10, abortInRun: true });
    await h.loop();
    expect(h.calls.filter((c) => c.startsWith('run-end'))).toEqual(['run-end:true']);
    // No claim after the run: the loop ended.
    expect(h.calls.filter((c) => c.startsWith('claim'))).toHaveLength(1);
    expect(h.timerStopped()).toBe(true);
  });

  it('a failing tick is logged and the loop goes on', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const h = harness({ ticks: 2, failClaimOnce: true });
      await h.loop();
      expect(h.calls.filter((c) => c.startsWith('run:'))).toEqual(['run:7:serve:42']);
      expect(error).toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });

  it('refuses to start while another process of the same worker is alive, touching nothing', async () => {
    const h = harness({ ticks: 2, otherPid: 100 });
    expect(await h.loop()).toEqual({ refusedBy: 100 });
    // No heartbeat, no dead-run check, no claim, no timer, and the other process's row stays.
    expect(h.calls).toEqual(['other:beat:serve:42:15000']);
    expect(h.ops.heartbeat).not.toHaveBeenCalled();
    expect(h.ops.clearHeartbeat).not.toHaveBeenCalled();
    expect(h.ops.failDeadRuns).not.toHaveBeenCalled();
    expect(h.ops.claimQueued).not.toHaveBeenCalled();
  });

  it('a heartbeat that hangs does not block the later beats', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const controller = new AbortController();
      let fire: (() => void) | undefined;
      let beats = 0;
      const ops: Partial<ServeOps> = {
        otherWorkerAlive: () => Promise.resolve(undefined),
        // The first beat never answers (a lost connection); later ones do.
        heartbeat: () => {
          beats += 1;
          return beats === 1 ? new Promise<void>(() => undefined) : Promise.resolve();
        },
        clearHeartbeat: () => Promise.resolve(),
        failDeadRuns: () => Promise.resolve(0),
        claimQueued: () => Promise.resolve(undefined),
      };
      const loop = serveLoop({
        client: runClient,
        beatClient,
        runDeps: { clock: fakeClock(NOW) } as unknown as RunDeps,
        worker: 'serve',
        pid: 42,
        tickMs: 2000,
        beatTimeoutMs: 5,
        signal: controller.signal,
        ops,
        timers: {
          every: (_ms, fn) => {
            fire = fn;
            return () => undefined;
          },
          sleep: () => new Promise((resolve) => setTimeout(resolve, 20)),
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 30));
      fire?.();
      await settled();
      controller.abort();
      await loop;
      expect(beats).toBe(2);
      expect(error).toHaveBeenCalledWith('worker:serve: heartbeat failed', expect.any(Error));
    } finally {
      error.mockRestore();
    }
  });
});

describe('exitOnConnectionError', () => {
  it('a database connection error is logged and ends the process (the dead-worker check takes over)', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const exits: number[] = [];
      const client = new EventEmitter();
      client.on(
        'error',
        exitOnConnectionError('run', (code) => exits.push(code)),
      );
      client.emit('error', new Error('Connection terminated unexpectedly'));
      expect(exits).toEqual([1]);
      expect(error).toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});

describe('serveLoop and the ruleset', () => {
  it('loads no ruleset between claim and run: a failing loader cannot leave the run running', async () => {
    const controller = new AbortController();
    let loads = 0;
    const runDeps = {
      clock: fakeClock(NOW),
      rulesetFor: () => {
        loads += 1;
        return Promise.reject(new Error('own rule OWN-900 cannot be read'));
      },
    } as unknown as RunDeps;
    const handed: RunDeps[] = [];
    let claims = 0;
    await serveLoop({
      client: runClient,
      beatClient,
      runDeps,
      worker: 'serve',
      pid: 42,
      tickMs: 2000,
      signal: controller.signal,
      ops: {
        otherWorkerAlive: () => Promise.resolve(undefined),
        heartbeat: () => Promise.resolve(),
        clearHeartbeat: () => Promise.resolve(),
        failDeadRuns: () => Promise.resolve(0),
        claimQueued: () => {
          claims += 1;
          return Promise.resolve(claims === 1 ? RUN : undefined);
        },
        runManualScan: (_client, deps) => {
          handed.push(deps);
          return Promise.resolve();
        },
      },
      timers: {
        every: () => () => undefined,
        sleep: () => {
          controller.abort();
          return Promise.resolve();
        },
      },
    });
    // The claimed run reaches runManualScan, whose own error handling ends it; the ruleset is
    // loaded inside the run's compliance step, under the re-check lock.
    expect(handed).toEqual([runDeps]);
    expect(loads).toBe(0);
  });
});
