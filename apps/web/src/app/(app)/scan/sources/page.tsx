import type { Metadata } from 'next';
import Link from 'next/link';
import { loadSources } from '@/data/sources.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { VERTICAL_LABEL } from '@/design/semantics.ts';
import { activeVerticalsLine, CAPTURE_LINK, SOURCES_TITLE } from './copy.ts';
import { SourcesEmpty, SourcesList } from './sources-view.tsx';

export const metadata: Metadata = { title: `${SOURCES_TITLE} — BetPromoAI` };
export const dynamic = 'force-dynamic';

/** Sources (spec §5.5, screen 8): each source, whether it was read, and its count per vertical. */
export default async function SourcesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const client = await dbPool().connect();
  let rows;
  let verticals;
  try {
    rows = await loadSources(client);
    verticals = (await loadWorkspace(client))?.verticals ?? [];
  } finally {
    client.release();
  }
  return (
    <div className="grid gap-6">
      <header className="flex items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-xl font-bold tracking-tight">{SOURCES_TITLE}</h1>
          <p className="text-small text-tertiary">
            {activeVerticalsLine(verticals.map((v) => VERTICAL_LABEL[v]))}
          </p>
        </div>
        <Link href="/scan" className="rounded-sm text-small text-accent-text hover:underline">
          {CAPTURE_LINK}
        </Link>
      </header>
      {rows.length === 0 ? <SourcesEmpty /> : <SourcesList rows={rows} verticals={verticals} />}
    </div>
  );
}
