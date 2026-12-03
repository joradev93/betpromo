/**
 * pnpm worker:serve
 *
 * The manual scan worker (S10f spec §6.6): it runs until Ctrl+C. Its heartbeat is written every
 * 2 s on its own database connection and timer for the whole life of the process, also while a run
 * executes, so the page knows the worker is running and a run is never failed as dead while it
 * works. Every 2 s it fails the runs of a dead worker (no heartbeat for 60 s, spec §6.1), claims the
 * oldest queued run and runs it on a second connection (the per-competitor lock is held by that
 * session). Item pages whose text changed are parsed with the live model (ANTHROPIC_API_KEY, from
 * the git-ignored .env), so a run costs AI calls, within the run's limits.
 *
 * Only one process of this worker runs at a time: while another one has beaten within 15 s, it
 * refuses to start (exit 3) and touches nothing, so two processes never fail each other's runs or
 * split the month's spend between two budget guards. A worker that stops cleanly (Ctrl+C) removes
 * its heartbeat row, so the next one can start at once; one that dies leaves the row to age out.
 *
 * Ctrl+C during a run stops it as Stop does: the page in hand is finished, nothing else is read,
 * the run ends 'stopped', then the process exits. A second Ctrl+C exits at once.
 *
 * A heartbeat that does not answer within 10 s counts as failed, so it never blocks the later
 * beats. A database connection that breaks (an 'error' event on either client) ends the process
 * with exit code 1: its heartbeat stops, the page's dead-worker check fails the run in hand after
 * 60 s ('worker_stopped'), and `pnpm worker:serve` starts a fresh worker. Exiting is chosen over
 * ending the run here because the broken connection is the one that would have to write that end.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCAN_PARSER_MODEL } from '@betpromo/domain';
import { anthropicClient } from '@betpromo/parser';
import type { ClientBase } from 'pg';
import pg from 'pg';
import { databaseUrl } from '../../../db/config.ts';
import { currentRuleset } from '../../web/src/data/ruleset.ts';
import { uploadsDir } from '../../web/src/uploads/store.ts';
import { playwrightLauncher } from './browser-fetcher.ts';
import { SCAN_DEBUG_DIR } from './manual/parse-debug.ts';
import type { RunDeps } from './manual/run.ts';
import { runManualScan } from './manual/run.ts';
import {
  claimQueued,
  clearHeartbeat,
  failDeadRuns,
  heartbeat,
  otherWorkerAlive,
} from './manual/store.ts';
import { realClock } from './pacer.ts';
import { parserVersion } from './parser-version.ts';

/** A running run fails when its worker has written no heartbeat for this long (spec §6.1). */
export const DEAD_AFTER_MS = 60_000;
export const TICK_MS = 2000;
export const WORKER_NAME = 'serve';
/** Another process of the same worker seen this recently is alive: this one refuses to start. */
export const ALIVE_WITHIN_MS = 15_000;
/** A heartbeat not answered within this time failed; the next beat is tried on time. */
export const BEAT_TIMEOUT_MS = 10_000;

export interface ServeOps {
  readonly otherWorkerAlive: typeof otherWorkerAlive;
  readonly heartbeat: typeof heartbeat;
  readonly clearHeartbeat: typeof clearHeartbeat;
  readonly failDeadRuns: typeof failDeadRuns;
  readonly claimQueued: typeof claimQueued;
  readonly runManualScan: typeof runManualScan;
}

export interface ServeTimers {
  /** Waits `ms`, or less when `signal` aborts. */
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  /** Calls `fn` every `ms` until the returned function is called. */
  every(ms: number, fn: () => void): () => void;
}

export interface ServeDeps {
  /** The connection runs execute on (the competitor lock is session-level). */
  readonly client: ClientBase;
  /** The heartbeat's own connection: never queued behind a run's queries. */
  readonly beatClient: ClientBase;
  /**
   * What every run uses. The ruleset is not loaded here: the run's compliance step loads it under
   * the re-check lock right before re-checking (`runDeps.rulesetFor`), so nothing that can fail
   * runs between claiming a run and `runManualScan`, whose own error handling ends the run.
   */
  readonly runDeps: RunDeps;
  readonly worker: string;
  readonly pid: number;
  readonly tickMs: number;
  /** A beat not answered within this time failed (default BEAT_TIMEOUT_MS). */
  readonly beatTimeoutMs?: number;
  /** Aborted by Ctrl+C: the run in hand stops as Stop does, then the loop ends. */
  readonly signal: AbortSignal;
  readonly ops?: Partial<ServeOps>;
  readonly timers?: ServeTimers;
}

const realTimers: ServeTimers = {
  sleep: (ms, signal) =>
    new Promise((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      const done = (): void => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener('abort', done);
    }),
  every: (ms, fn) => {
    const timer = setInterval(fn, ms);
    return () => {
      clearInterval(timer);
    };
  },
};

/**
 * Runs until `signal` aborts. Refuses to start, touching nothing (no heartbeat, no dead-run check,
 * no claim), while another live process of the same worker name exists: it returns that pid.
 */
export async function serveLoop(deps: ServeDeps): Promise<{ refusedBy?: number }> {
  const ops: ServeOps = {
    otherWorkerAlive,
    heartbeat,
    clearHeartbeat,
    failDeadRuns,
    claimQueued,
    runManualScan,
    ...deps.ops,
  };
  const timers = deps.timers ?? realTimers;
  const { client, beatClient, runDeps, worker, pid, tickMs, signal } = deps;
  const claimant = `${worker}:${String(pid)}`;
  const now = (): Date => new Date(runDeps.clock.now());

  const other = await ops.otherWorkerAlive(beatClient, worker, pid, now(), ALIVE_WITHIN_MS);
  if (other !== undefined) return { refusedBy: other };

  // One beat at a time: a slow database never piles beats up. A beat that does not answer in time
  // failed, so a hung query never blocks the later beats.
  const beatTimeoutMs = deps.beatTimeoutMs ?? BEAT_TIMEOUT_MS;
  const beatOnce = async (): Promise<void> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        ops.heartbeat(beatClient, worker, pid, now()),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`heartbeat not answered within ${String(beatTimeoutMs)} ms`));
          }, beatTimeoutMs);
        }),
      ]);
    } catch (error) {
      console.error('worker:serve: heartbeat failed', error);
    } finally {
      clearTimeout(timer);
    }
  };
  // The beat in flight, if any. The clean stop waits for it before removing the row; the row is
  // removed on the beat's own connection, which runs its queries in order, so no beat writes after.
  let beating: Promise<void> | undefined;
  const beat = (): Promise<void> => {
    beating ??= beatOnce().finally(() => {
      beating = undefined;
    });
    return beating;
  };
  await beat();
  const stopBeating = timers.every(tickMs, () => void beat());
  try {
    while (!signal.aborted) {
      let ran = false;
      try {
        await ops.failDeadRuns(client, now(), DEAD_AFTER_MS);
        const run = await ops.claimQueued(client, now(), claimant);
        if (run !== undefined) {
          console.log(`worker:serve: run ${String(run.id)} started`);
          await ops.runManualScan(client, runDeps, run, { claimant, stop: signal });
          console.log(`worker:serve: run ${String(run.id)} ended`);
          ran = true;
        }
      } catch (error) {
        console.error('worker:serve: tick failed', error);
      }
      // After a run the next queued run is claimed at once; otherwise wait one tick.
      if (!ran && !signal.aborted) await timers.sleep(tickMs, signal);
    }
  } finally {
    stopBeating();
    // A clean stop: no beat is left to come, so the row goes and a new worker may start at once.
    await beating;
    try {
      await ops.clearHeartbeat(beatClient, worker, pid);
    } catch (error) {
      // The row then ages out: a new worker starts once it is ALIVE_WITHIN_MS old.
      console.error('worker:serve: could not clear the heartbeat', error);
    }
  }
  return {};
}

/**
 * The 'error' listener of a database connection: log it and end the process (exit code 1). Without
 * a listener pg's 'error' event would crash the process with no word of why.
 */
export function exitOnConnectionError(
  name: string,
  exit: (code: number) => void = (code) => process.exit(code),
): (error: Error) => void {
  return (error) => {
    console.error(`worker:serve: the ${name} database connection broke; the worker stops`, error);
    exit(1);
  };
}

async function main(): Promise<void> {
  const env = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (existsSync(env)) process.loadEnvFile(env);
  if ((process.env['ANTHROPIC_API_KEY'] ?? '') === '') {
    console.error('ANTHROPIC_API_KEY is not set. Put it in .env (see .env.example).');
    process.exit(2);
  }

  const controller = new AbortController();
  let stopAt = 0;
  process.on('SIGINT', () => {
    if (controller.signal.aborted) {
      // One Ctrl+C can arrive twice (from the terminal and from a parent such as pnpm or
      // dev:all): only a second press, later, quits at once.
      if (Date.now() - stopAt > 1000) process.exit(130);
      return;
    }
    stopAt = Date.now();
    console.log('worker:serve: stopping after the page in hand (Ctrl+C again to quit at once)');
    controller.abort();
  });

  let refused: number | undefined;
  const client = new pg.Client({ connectionString: databaseUrl() });
  // pg drops a beat query not answered in time, so it cannot hold the connection's queue.
  const beatClient = new pg.Client({
    connectionString: databaseUrl(),
    query_timeout: BEAT_TIMEOUT_MS,
  });
  client.on('error', exitOnConnectionError('run'));
  beatClient.on('error', exitOnConnectionError('heartbeat'));
  await client.connect();
  await beatClient.connect();
  try {
    console.log(`worker:serve: starting as ${WORKER_NAME}:${String(process.pid)} (Ctrl+C to stop)`);
    const { refusedBy } = await serveLoop({
      client,
      beatClient,
      runDeps: {
        clock: realClock,
        launcher: playwrightLauncher(),
        model: anthropicClient({ effort: 'medium', model: SCAN_PARSER_MODEL }),
        newId: randomUUID,
        tzOffsetMinutes: -new Date().getTimezoneOffset(),
        parserVersion: parserVersion(),
        rulesetFor: currentRuleset,
        uploadsDir: uploadsDir(),
        parseDebugDir: SCAN_DEBUG_DIR,
      },
      worker: WORKER_NAME,
      pid: process.pid,
      tickMs: TICK_MS,
      signal: controller.signal,
    });
    refused = refusedBy;
  } finally {
    await client.end();
    await beatClient.end();
  }
  if (refused !== undefined) {
    console.error(
      `Another scan worker is already running (pid ${String(refused)}). Stop it first.`,
    );
    process.exit(3);
  }
}

// Run only as the entry point (`tsx apps/worker/src/serve.ts`), not when a test imports the loop.
function isEntry(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}
if (isEntry()) await main();
