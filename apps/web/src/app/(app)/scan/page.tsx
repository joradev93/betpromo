import type { Metadata } from 'next';
import { loadCapture } from '@/data/capture.ts';
import { learnSites, runFeed, startPreview } from '@/data/manual-scan.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { CaptureEmpty } from './capture-view.tsx';
import { ClearOnboardingDraft } from './clear-draft.tsx';
import { SCAN_TITLE } from './copy.ts';
import { ScanLive } from './scan-live.tsx';

export const metadata: Metadata = { title: 'Scan — BetPromoAI' };
export const dynamic = 'force-dynamic';

/**
 * Scan (S10f spec §8; was S10d's capture screen): where onboarding lands. With no run yet, what a
 * scan does, the limits and "Run scan" — nothing runs and the extension is not contacted before
 * the click (owner decision M1). Otherwise the latest run's log, live while it is active, and the
 * earlier runs. The server renders the first feed; `ScanLive` polls while a run is active.
 * `?start=1` (the re-scan banner's "Re-scan all") opens the start dialog at once.
 */
export default async function ScanPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string; readonly start?: string }>;
}) {
  await awaitDelay(searchParams);
  const openStart = (await searchParams).start === '1';
  const now = new Date();
  const client = await dbPool().connect();
  let capture;
  let feed;
  let preview;
  let sites;
  try {
    capture = await loadCapture(client);
    feed = await runFeed(client, 0, now);
    preview = await startPreview(client, now);
    sites = await learnSites(client);
  } finally {
    client.release();
  }
  const empty = capture.competitors.length === 0 && capture.sources.length === 0;
  return (
    <div className="grid gap-6">
      <ClearOnboardingDraft />
      {empty ? (
        <>
          <h1 className="text-xl font-bold tracking-tight">{SCAN_TITLE}</h1>
          <CaptureEmpty />
        </>
      ) : (
        <ScanLive
          // A new run, or the end of one, starts the live part afresh from the server's feed.
          key={`${String(feed.run?.id ?? 'none')}:${feed.run?.status ?? ''}`}
          initialFeed={feed}
          preview={preview}
          sources={capture.sources}
          competitors={capture.competitors}
          sites={sites}
          products={capture.products}
          openStart={openStart}
        />
      )}
    </div>
  );
}
