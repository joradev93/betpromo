import type { Metadata } from 'next';
import Link from 'next/link';
import { loadCapture } from '@/data/capture.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { Capture } from './capture.tsx';
import { CaptureEmpty } from './capture-view.tsx';
import { ClearOnboardingDraft } from './clear-draft.tsx';
import { CAPTURE_SUB, CAPTURE_TITLE, SOURCES_LINK } from './copy.ts';

export const metadata: Metadata = { title: 'Your first scan — BetPromoAI' };
export const dynamic = 'force-dynamic';

/**
 * Capture (spec §5.3, screens 8 and 9): where onboarding lands after "Create project". Per
 * competitor and per own source, what is learned, what waits and why. Nothing on this page starts
 * a server scan or a model call (owner decisions O3, O4).
 */
export default async function ScanPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const client = await dbPool().connect();
  let capture;
  try {
    capture = await loadCapture(client);
  } finally {
    client.release();
  }
  const empty = capture.competitors.length === 0 && capture.sources.length === 0;
  return (
    <div className="grid gap-6">
      <ClearOnboardingDraft />
      <header className="flex items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-xl font-bold tracking-tight">{CAPTURE_TITLE}</h1>
          <p className="text-small text-tertiary">{CAPTURE_SUB}</p>
        </div>
        <Link
          href="/scan/sources"
          className="rounded-sm text-small text-accent-text hover:underline"
        >
          {SOURCES_LINK}
        </Link>
      </header>
      {empty ? (
        <CaptureEmpty />
      ) : (
        <Capture
          competitors={capture.competitors}
          sources={capture.sources}
          hasWebsite={capture.hasWebsite}
          products={capture.products}
        />
      )}
    </div>
  );
}
