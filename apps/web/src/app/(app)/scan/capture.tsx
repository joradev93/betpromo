'use client';

import type { Product } from '@betpromo/domain';
import { useEffect, useRef } from 'react';
import type { LearnSite } from '@/data/manual-scan.ts';
import { extensionBridge } from '@/lib/extension-bridge.ts';
import type { ItemKey, RunRow, StepRow } from '../../../../../worker/src/manual/store.ts';
import { reportLearningOutcome, reportLearningProgress } from './actions.ts';
import type { StoredLive } from './learning-loop.ts';
import { startLearningLoop } from './learning-loop.ts';

/** The site this tab learns (`StoredLive`), so a return to the page resumes it. */
const LIVE_KEY = 'betpromo.scan.learning.v1';
/** This tab's id for the learning lease (spec §6.2). */
const TAB_KEY = 'betpromo.scan.tab.v1';

/** A random id kept for the life of this tab; a new tab (or no storage) gets its own. */
function tabId(): string {
  try {
    const stored = window.sessionStorage.getItem(TAB_KEY);
    if (stored !== null && stored !== '') return stored;
    const id = crypto.randomUUID();
    window.sessionStorage.setItem(TAB_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function readLive(scanRunId: number): StoredLive | undefined {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(LIVE_KEY) ?? 'null');
    if (parsed === null || typeof parsed !== 'object') return undefined;
    const { scanRunId: id, key, runId } = parsed as Record<string, unknown>;
    if (id !== scanRunId || typeof key !== 'string' || typeof runId !== 'string') return undefined;
    return { scanRunId, key: key as ItemKey, runId };
  } catch {
    return undefined;
  }
}

function writeLive(live: StoredLive | undefined): void {
  try {
    if (live === undefined) window.sessionStorage.removeItem(LIVE_KEY);
    else window.sessionStorage.setItem(LIVE_KEY, JSON.stringify(live));
  } catch {
    // Storage unavailable: a return to the page does not resume this site's live status.
  }
}

export interface LearningDriverProps {
  /** The run, while it is `learning`. */
  readonly run: RunRow;
  /** The run's steps so far, from the feed. */
  readonly steps: readonly StepRow[];
  readonly sites: readonly LearnSite[];
  readonly products: readonly Product[];
  /** Stop was clicked on this page: no site may start any more. */
  readonly stopping: boolean;
}

/**
 * Learning in the browser for a manual scan (S10f spec §6.2). Mounted only while the run is
 * `learning` and Stop was not asked; it renders nothing (the log comes from the stored steps).
 * The loop itself is `learning-loop.ts`; this component feeds it the page's latest data and the
 * tab's storage.
 */
export function LearningDriver({ run, steps, sites, products, stopping }: LearningDriverProps) {
  const latest = useRef({ run, steps, sites, products, stopping });
  useEffect(() => {
    latest.current = { run, steps, sites, products, stopping };
  }, [run, steps, sites, products, stopping]);

  const runId = run.id;
  useEffect(
    () =>
      startLearningLoop({
        runId,
        tab: tabId(),
        bridge: extensionBridge(),
        origin: window.location.origin,
        current: () => latest.current,
        progress: reportLearningProgress,
        outcome: reportLearningOutcome,
        storage: { read: readLive, write: writeLive },
        onError: (error) => console.error('scan: could not report learning', error),
      }),
    [runId],
  );

  return null;
}
