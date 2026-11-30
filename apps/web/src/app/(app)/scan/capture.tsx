'use client';

import type { Product } from '@betpromo/domain';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { RunState } from '../../../../../extension/src/messages.ts';
// Types only: the loader in @/data/capture.ts is server-only and never enters this module graph.
import type { CaptureCompetitor, CaptureSource } from '@/data/capture.ts';
import { extensionBridge, ping, reconStatus, startRecon } from '@/lib/extension-bridge.ts';
import type { NavigatorLike, Support } from '../extension/detect.ts';
import { browserSupport } from '../extension/detect.ts';
import { clearLearningFailure, recordLearningFailure } from './actions.ts';
import { CompetitorBlock, SourcesBlock } from './capture-view.tsx';
import { COMPETITORS_HEADING, LEAVE_PAGE, STOP, STOPPED, STOPS_AFTER_CURRENT } from './copy.ts';
import type { ExtensionState, LiveLearning } from './steps.ts';
import {
  captureSteps,
  countMiss,
  needsExtension,
  nextToLearn,
  settleRun,
  sourceSteps,
} from './steps.ts';

/** How often the extension is pinged and a running learning run is asked for its state. */
const TICK_MS = 1000;
/** `{ domain: runId }` of the runs started in this tab, so a return resumes their live status. */
const RUNS_KEY = 'betpromo.capture.runs.v1';

/** The longest wait for any extension answer; a timeout counts as no answer. */
const BRIDGE_TIMEOUT_MS = 5000;
const NO_ANSWER = 'The extension did not answer';

type Runs = Record<string, string>;

/** `call`, or `fallback` when it has not settled within BRIDGE_TIMEOUT_MS (or it failed). */
function withTimeout<T>(call: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), BRIDGE_TIMEOUT_MS);
  });
  return Promise.race([call.catch(() => fallback), timeout]).finally(() => clearTimeout(timer));
}

function readRuns(): Runs {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(RUNS_KEY) ?? '{}');
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string'),
    );
  } catch {
    return {};
  }
}

function writeRun(domain: string, runId: string | undefined): void {
  try {
    const others = Object.entries(readRuns()).filter(([d]) => d !== domain);
    const runs = runId === undefined ? others : [...others, [domain, runId]];
    window.sessionStorage.setItem(RUNS_KEY, JSON.stringify(Object.fromEntries(runs)));
  } catch {
    // Storage unavailable: the live status is simply not resumed after leaving the page.
  }
}

function without(
  live: Readonly<Record<string, LiveLearning>>,
  id: string,
): Record<string, LiveLearning> {
  return Object.fromEntries(Object.entries(live).filter(([key]) => key !== id));
}

export interface CaptureProps {
  readonly competitors: readonly CaptureCompetitor[];
  readonly sources: readonly CaptureSource[];
  readonly hasWebsite: boolean;
  readonly products: readonly Product[];
}

/**
 * The capture screen's live part (spec §5.3). It pings the extension every second; while it is
 * connected it learns the next competitor site (one at a time, never one whose last attempt
 * failed) from the page address stored at create, and asks the running run for its log every
 * second. The lasting outcome is on the server — learned is a `site_manifests` row the extension
 * posts itself, failed is `competitor_learning.last_failure` — so a finished run refreshes the page
 * data. Nothing here starts a server scan.
 */
export function Capture({ competitors, sources, hasWebsite, products }: CaptureProps) {
  const router = useRouter();
  const [support, setSupport] = useState<Support | undefined>(undefined);
  const [found, setFound] = useState<boolean | undefined>(undefined);
  const [live, setLive] = useState<Readonly<Record<string, LiveLearning>>>({});
  const [stopped, setStopped] = useState(false);
  // Sites the operator pressed "Try again" on: started even after Stop.
  const [retried, setRetried] = useState<ReadonlySet<string>>(() => new Set());
  const [retrying, startRetry] = useTransition();
  const starting = useRef(false);
  const liveRef = useRef(live);
  const competitorsRef = useRef(competitors);

  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  useEffect(() => {
    competitorsRef.current = competitors;
  }, [competitors]);

  const extension: ExtensionState | 'checking' =
    found === true
      ? 'connected'
      : found === undefined || support === undefined
        ? 'checking'
        : support === 'chrome'
          ? 'missing'
          : 'not_chrome';

  // Every second: ping, resume this tab's runs once, then poll each running run.
  useEffect(() => {
    const bridge = extensionBridge();
    const misses = new Map<string, number>();
    let cancelled = false;
    let busy = false;
    let resumed = false;

    const domainOf = (id: string): string | undefined =>
      competitorsRef.current.find((c) => c.id === id)?.domain;

    const resume = (): void => {
      const runs = readRuns();
      const back: Record<string, LiveLearning> = {};
      for (const c of competitorsRef.current) {
        const runId = runs[c.domain];
        if (runId === undefined) continue;
        if (c.learned || c.lastFailure !== undefined) writeRun(c.domain, undefined);
        else back[c.id] = { runId, state: { state: 'running', log: [] } };
      }
      if (Object.keys(back).length > 0) {
        liveRef.current = { ...back, ...liveRef.current };
        setLive((now) => ({ ...back, ...now }));
      }
    };

    const tick = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      try {
        const connected = await withTimeout(ping(bridge), false);
        if (cancelled) return;
        setFound(connected);
        setSupport(browserSupport(navigator as NavigatorLike));
        if (!resumed) {
          resumed = true;
          resume();
        }
        for (const [id, run] of Object.entries(liveRef.current)) {
          if (run.state.state !== 'running') continue;
          const status = await withTimeout(reconStatus(bridge, run.runId), undefined);
          if (cancelled) return;
          let answer: RunState | 'lost';
          if (status === undefined) {
            // A lost run is stored as a failure (see countMiss and settleRun): it is not restarted
            // by itself, because a restart opens the competitor's site again.
            const miss = countMiss(misses.get(run.runId), connected);
            misses.set(run.runId, miss.misses);
            if (!miss.lost) continue;
            answer = 'lost';
          } else {
            answer = status;
          }
          misses.delete(run.runId);
          const domain = domainOf(id);
          // The competitor left the list (a refresh after Settings changed it): nothing to show.
          if (domain === undefined) continue;
          const next = settleRun(domain, run, answer);
          liveRef.current = { ...liveRef.current, [id]: next };
          setLive((now) => (now[id]?.runId === run.runId ? { ...now, [id]: next } : now));
          if (next.state.state === 'running') continue;
          writeRun(domain, undefined);
          const settle =
            next.state.state === 'done'
              ? clearLearningFailure(id)
              : recordLearningFailure(id, next.state.reason);
          void settle
            .catch((error: unknown) => console.error('capture: could not save the outcome', error))
            .finally(() => router.refresh());
        }
      } finally {
        busy = false;
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), TICK_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [router]);

  // Starts the next site when the extension is connected and nothing is running.
  useEffect(() => {
    if (extension !== 'connected' || starting.current) return;
    const id = nextToLearn(competitors, live, stopped, retried);
    const competitor = competitors.find((c) => c.id === id);
    if (id === undefined || competitor?.url === undefined) return;
    starting.current = true;
    const { domain, url } = competitor;
    void withTimeout(startRecon(extensionBridge(), url, products, window.location.origin), {
      error: NO_ANSWER,
    }).then((started) => {
      starting.current = false;
      if (typeof started === 'string') {
        writeRun(domain, started);
        setLive((now) => ({
          ...now,
          [id]: { runId: started, state: { state: 'running', log: [] } },
        }));
        return;
      }
      setLive((now) => ({
        ...now,
        [id]: { runId: '', state: { state: 'failed', log: [], reason: started.error } },
      }));
      void recordLearningFailure(id, started.error)
        .catch((error: unknown) => console.error('capture: could not save the outcome', error))
        .finally(() => router.refresh());
    });
  }, [extension, competitors, live, stopped, retried, products, router]);

  const retry = (id: string): void => {
    startRetry(async () => {
      try {
        await clearLearningFailure(id);
      } catch (error) {
        console.error('capture: could not clear the failure', error);
        return;
      }
      setRetried((now) => new Set(now).add(id));
      setLive((now) => without(now, id));
      router.refresh();
    });
  };

  const running = Object.values(live).some((l) => l.state.state === 'running');
  const canLearn = running || nextToLearn(competitors, live, false) !== undefined;

  return (
    <div className="grid gap-6">
      {competitors.length === 0 ? null : (
        <section className="grid gap-3" aria-label={COMPETITORS_HEADING}>
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-medium text-secondary">{COMPETITORS_HEADING}</h2>
            {extension !== 'connected' || !canLearn ? null : stopped ? (
              <p data-testid="capture-stopped" className="text-small text-tertiary">
                {running ? STOPS_AFTER_CURRENT : STOPPED}
              </p>
            ) : (
              <div className="flex items-center gap-3">
                <p className="text-small text-tertiary">{LEAVE_PAGE}</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setStopped(true)}
                >
                  {STOP}
                </Button>
              </div>
            )}
          </div>
          {competitors.map((c) => {
            const l = live[c.id];
            const checking = extension === 'checking' && needsExtension(c, l);
            const steps = captureSteps(
              c,
              l,
              extension === 'checking' ? 'connected' : extension,
              stopped,
            );
            const failed =
              l === undefined
                ? !c.learned && c.lastFailure !== undefined
                : l.state.state === 'failed';
            return (
              <CompetitorBlock
                key={c.id}
                domain={c.domain}
                steps={checking ? steps.slice(-1) : steps}
                checking={checking}
                {...(extension !== 'connected' && extension !== 'checking' && needsExtension(c, l)
                  ? { blocked: extension }
                  : {})}
                {...(failed ? { retry: { pending: retrying, onRetry: () => retry(c.id) } } : {})}
              />
            );
          })}
        </section>
      )}
      <SourcesBlock lines={sourceSteps(sources, hasWebsite)} />
    </div>
  );
}
