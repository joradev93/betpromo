/**
 * The learning loop of a manual scan (S10f spec §6.2), without React: `capture.tsx` mounts it
 * while the run is `learning`, and the unit test drives it with a fake extension and fake timers.
 *
 * Every tick (one second):
 * - Nothing at all once Stop was asked (on this page, or in the feed) or the run left `learning`:
 *   the site in hand finishes in the extension (it has no cancel), no next site starts.
 * - While a site is learned, the learning lease is renewed (an empty progress report), on its own
 *   and also while a tick waits on the extension, so a slow or missing status answer never lets a
 *   second tab take the lease and open the same site.
 * - An outcome is kept until the server stored it. A report that fails is retried alone on the
 *   next ticks; the site stays "in hand" meanwhile, so it is never opened a second time.
 * - Without the extension on the first ping, every site still to learn is reported skipped.
 * - Otherwise this tab follows its own recon (`settleRun`, `countMiss`; the whole log each tick),
 *   or takes the lease and starts the next site still to learn.
 */
import type { Product } from '@betpromo/domain';
import type { RunState } from '../../../../../extension/src/messages.ts';
import type { LearnOutcome, LearnSite } from '@/data/manual-scan.ts';
import type { Bridge } from '@/lib/extension-bridge.ts';
import { ping, reconStatus, startRecon } from '@/lib/extension-bridge.ts';
import type { ItemKey, RunRow, StepRow } from '../../../../../worker/src/manual/store.ts';
import type { LiveLearning } from './steps.ts';
import { countMiss, reportLines, settleRun, unsettledLearnItems } from './steps.ts';

/** The longest wait for any extension answer; a timeout counts as no answer. */
const BRIDGE_TIMEOUT_MS = 5000;
const NO_ANSWER = 'The extension did not answer';

/** `call`, or `fallback` when it has not settled within BRIDGE_TIMEOUT_MS (or it failed). */
export function withTimeout<T>(call: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), BRIDGE_TIMEOUT_MS);
  });
  return Promise.race([call.catch(() => fallback), timeout]).finally(() => clearTimeout(timer));
}

/** The site this tab learns, kept in the tab's storage so a return to the page resumes it. */
export interface StoredLive {
  readonly scanRunId: number;
  readonly key: ItemKey;
  /** The extension's recon run id. */
  readonly runId: string;
}

export interface LearningLoopDeps {
  readonly runId: number;
  /** This tab's lease id. */
  readonly tab: string;
  readonly bridge: Bridge;
  /** The web app's origin, which the extension posts the learned manifest to. */
  readonly origin: string;
  /** The page's latest data, read on every tick. */
  readonly current: () => {
    readonly run: RunRow;
    readonly steps: readonly StepRow[];
    readonly sites: readonly LearnSite[];
    readonly products: readonly Product[];
    /** Stop was clicked on this page. */
    readonly stopping: boolean;
  };
  readonly progress: (
    runId: number,
    key: ItemKey,
    tab: string,
    lines: string[],
  ) => Promise<{ driver: boolean }>;
  readonly outcome: (runId: number, key: ItemKey, tab: string, o: LearnOutcome) => Promise<void>;
  readonly storage: {
    read(scanRunId: number): StoredLive | undefined;
    write(live: StoredLive | undefined): void;
  };
  readonly onError?: (error: unknown) => void;
}

type Live = StoredLive & LiveLearning;

/** Starts the loop (a first tick at once, then one per `tickMs`); returns its stop. */
export function startLearningLoop(deps: LearningLoopDeps, tickMs = 1000): () => void {
  const { runId, tab, bridge } = deps;
  const log = deps.onError ?? (() => undefined);
  const misses = new Map<string, number>();
  // Outcomes stored on the server by this tab: the poll shows the step a moment later.
  const settledHere = new Set<string>();
  // Outcomes not stored yet: retried every tick, and nothing else happens until they are.
  const pending = new Map<ItemKey, LearnOutcome>();
  const stored = deps.storage.read(runId);
  let live: Live | undefined =
    stored === undefined ? undefined : { ...stored, state: { state: 'running', log: [] } };
  let firstRound = true;
  // The first ping found no extension (missing, or not Chrome): sites are skipped, not learned.
  let noExtension = false;
  let cancelled = false;
  let busy = false;
  let renewing = false;

  const halted = (): boolean => {
    const { run, stopping } = deps.current();
    return cancelled || stopping || run.stopRequested || run.status !== 'learning';
  };

  /** Sends every outcome not stored yet; a stored one ends the site in hand. */
  const flush = async (): Promise<void> => {
    for (const [key, outcome] of [...pending]) {
      try {
        await deps.outcome(runId, key, tab, outcome);
      } catch (error) {
        log(error);
        continue;
      }
      pending.delete(key);
      settledHere.add(key);
      if (live?.key === key) {
        live = undefined;
        deps.storage.write(undefined);
      }
    }
  };

  const settle = async (key: ItemKey, outcome: LearnOutcome): Promise<void> => {
    pending.set(key, outcome);
    await flush();
  };

  const toLearn = (): ItemKey[] => {
    const { run, steps } = deps.current();
    return unsettledLearnItems(run, steps, settledHere).filter((k) => !pending.has(k));
  };

  /** Keeps the lease while a site is in hand, whatever the extension answers. */
  const renew = async (): Promise<void> => {
    const current = live;
    if (renewing || current === undefined || halted()) return;
    renewing = true;
    try {
      await deps.progress(runId, current.key, tab, []);
    } catch (error) {
      log(error);
    } finally {
      renewing = false;
    }
  };

  const follow = async (current: Live, connected: boolean): Promise<void> => {
    const status = await withTimeout(reconStatus(bridge, current.runId), undefined);
    if (halted()) return;
    let answer: RunState | 'lost';
    if (status === undefined) {
      const miss = countMiss(misses.get(current.runId), connected);
      misses.set(current.runId, miss.misses);
      if (!miss.lost) return;
      answer = 'lost';
    } else {
      answer = status;
    }
    misses.delete(current.runId);
    const site = deps.current().sites.find((s) => s.key === current.key);
    const next = settleRun(site?.domain ?? '', current, answer);
    try {
      await deps.progress(runId, current.key, tab, reportLines(next.state.log));
    } catch (error) {
      log(error);
    }
    if (halted() || next.state.state === 'running') return;
    await settle(
      current.key,
      next.state.state === 'done'
        ? { kind: 'learned' }
        : { kind: 'failed', reason: next.state.reason },
    );
  };

  const startNext = async (): Promise<void> => {
    const key = toLearn()[0];
    if (key === undefined) return;
    const { sites, products } = deps.current();
    const site = sites.find((s) => s.key === key);
    if (site === undefined) {
      // Not in the setup any more: nothing to open; the run moves on.
      await settle(key, { kind: 'failed', reason: NO_ANSWER });
      return;
    }
    const { driver } = await deps.progress(runId, key, tab, []);
    if (!driver || halted()) return;
    const started = await withTimeout(startRecon(bridge, site.url, products, deps.origin), {
      error: NO_ANSWER,
    });
    if (cancelled) return;
    if (typeof started === 'string') {
      live = { scanRunId: runId, key, runId: started, state: { state: 'running', log: [] } };
      deps.storage.write({ scanRunId: runId, key, runId: started });
      return;
    }
    await settle(key, { kind: 'failed', reason: started.error });
  };

  const tick = async (): Promise<void> => {
    if (busy || halted()) return;
    busy = true;
    try {
      if (pending.size > 0) {
        // Only the reports are retried: the site in hand is never opened again.
        await flush();
        return;
      }
      const connected = await withTimeout(ping(bridge), false);
      if (halted()) return;
      const first = firstRound;
      firstRound = false;
      if (!connected) {
        if (live !== undefined) {
          // A short outage: the run is followed again once the extension answers.
          await follow(live, false);
          return;
        }
        if (first) noExtension = true;
        if (!noExtension) return;
        // No extension (or not Chrome) after the first ping: every site still to learn is
        // skipped with that reason, so the run moves on to reading (spec §6.2).
        for (const key of toLearn())
          pending.set(key, { kind: 'skipped', reason: 'needs_extension' });
        await flush();
        return;
      }
      if (live !== undefined) await follow(live, true);
      else await startNext();
    } catch (error) {
      log(error);
    } finally {
      busy = false;
    }
  };

  const beat = (): void => {
    void renew();
    void tick();
  };
  beat();
  const timer = setInterval(beat, tickMs);
  return () => {
    cancelled = true;
    clearInterval(timer);
  };
}
