'use client';

import type { Product } from '@betpromo/domain';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { CaptureCompetitor, CaptureSource } from '@/data/capture.ts';
import type { LearnSite, RunFeed, StartPreview } from '@/data/manual-scan.ts';
import { stopScanAction } from './actions.ts';
import { LearningDriver } from './capture.tsx';
import { feedCursor, isActive, mergeFeed } from './run-steps.ts';
import { ScanView } from './run-view.tsx';
import { StartDialog } from './start-dialog.tsx';

/** How often an active run's feed is read (spec §6.4, M5). */
const POLL_MS = 5000;

export interface ScanLiveProps {
  /** The feed as the server rendered it: the latest run and all its steps. */
  readonly initialFeed: RunFeed;
  readonly preview: StartPreview;
  readonly sources: readonly CaptureSource[];
  readonly competitors: readonly CaptureCompetitor[];
  readonly sites: readonly LearnSite[];
  readonly products: readonly Product[];
  /**
   * Open the start dialog at once: the re-scan banner's "Re-scan all" links here with `?start=1`
   * (spec stage 02, one click). Ignored while a run is active.
   */
  readonly openStart?: boolean;
}

/**
 * The scan screen's live part (S10f spec §6, §8). It polls `/api/scan/run` every second only
 * while the run is active (learning, queued or running) and refreshes the page data when it ends.
 * With no active run nothing is polled and the extension is never contacted. While the run is
 * learning, `LearningDriver` drives the extension from this tab.
 */
export function ScanLive({
  initialFeed,
  preview,
  sources,
  competitors,
  sites,
  products,
  openStart = false,
}: ScanLiveProps) {
  const router = useRouter();
  const [feed, setFeed] = useState(initialFeed);
  const [dialog, setDialog] = useState(openStart && !isActive(initialFeed.run));
  // The address loses `?start=1` at once, so a reload, or the remount when a run starts or ends,
  // never opens the dialog again.
  useEffect(() => {
    if (openStart) router.replace('/scan', { scroll: false });
  }, [openStart, router]);
  const [stopping, setStopping] = useState(false);
  const feedRef = useRef(feed);
  useEffect(() => {
    feedRef.current = feed;
  }, [feed]);

  const active = isActive(feed.run);
  // The clock of the "Running for" line: set after mount (no server/client mismatch), ticking
  // only while a run is active.
  const [now, setNow] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!active) return;
    const tick = (): void => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      // A later run starts its clock afresh, never from this run's last tick.
      setNow(undefined);
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let busy = false;
    const tick = async (): Promise<void> => {
      if (busy) return;
      busy = true;
      try {
        const after = feedCursor(feedRef.current.steps);
        const response = await fetch(`/api/scan/run?after=${String(after)}`, {
          cache: 'no-store',
        });
        if (!response.ok || cancelled) return;
        const next = (await response.json()) as RunFeed;
        if (!cancelled) setFeed((prev) => mergeFeed(prev, next));
      } catch (error) {
        console.error('scan: could not read the run', error);
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active]);

  // The run ended: the page data (sources, competitors, earlier runs) is read again.
  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current && !active) router.refresh();
    wasActive.current = active;
  }, [active, router]);

  const run = feed.run;
  const stop = (): void => {
    if (run === undefined) return;
    setStopping(true);
    stopScanAction(run.id).catch((error: unknown) => {
      console.error('scan: could not stop', error);
      setStopping(false);
    });
  };

  return (
    <>
      <ScanView
        feed={feed}
        preview={preview}
        sources={sources}
        competitors={competitors}
        onRun={() => {
          setDialog(true);
          // The dialog shows the month's spend and the worker as they are now.
          router.refresh();
        }}
        onStop={stop}
        stopping={stopping}
        {...(now === undefined ? {} : { now })}
      />
      {run?.status === 'learning' && !run.stopRequested && !stopping ? (
        <LearningDriver
          run={run}
          steps={feed.steps}
          sites={sites}
          products={products}
          stopping={stopping}
        />
      ) : null}
      {dialog ? (
        <StartDialog
          preview={preview}
          hasRun={run !== undefined}
          onClose={() => setDialog(false)}
        />
      ) : null}
    </>
  );
}
