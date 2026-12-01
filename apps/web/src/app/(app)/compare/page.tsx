import type { CompareResult } from '@betpromo/compare';
import type { Product } from '@betpromo/domain';
import type { Metadata } from 'next';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { loadComparison } from '@/data/coverage.ts';
import { loadCompetitors } from '@/data/competitors.ts';
import { loadRescanNotice } from '@/data/settings.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import type { Party } from './coverage-table.tsx';
import { CoverageTable } from './coverage-table.tsx';
import { RescanNote, productFor } from './rescan-note.tsx';

export const metadata: Metadata = { title: 'Compare — BetPromoAI' };
export const dynamic = 'force-dynamic';

export default async function ComparePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const client = await dbPool().connect();
  let data: { result: CompareResult; parties: Party[]; waiting: readonly Product[] } | undefined;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace !== undefined) {
      const now = new Date();
      const [result, competitors, notice] = await Promise.all([
        loadComparison(client, workspace, now),
        loadCompetitors(client, workspace, now),
        loadRescanNotice(client),
      ]);
      data = {
        result,
        parties: competitors.map((c) => ({ id: c.id, label: c.domain })),
        // Products added in settings that competitors have not been read for (spec stage 02).
        waiting: notice?.products ?? [],
      };
    }
  } finally {
    client.release();
  }
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl font-bold tracking-tight">Comparison and gaps</h1>
        <p className="text-small text-tertiary">
          Which kinds of promotion you and each competitor offer, and where you have a gap.
        </p>
      </header>
      {data === undefined ? (
        <NoWorkspace />
      ) : (
        <>
          {data.result.status === 'nothing_to_compare' ? (
            <p className="text-small text-secondary">
              Nothing to compare against yet. Add your promotions to see gaps.
            </p>
          ) : null}
          {data.result.tables.map((t) => {
            const added = productFor(t.vertical, data.waiting);
            return (
              <CoverageTable
                key={t.vertical}
                table={t}
                competitors={data.parties}
                youAdded={data.result.status === 'compared'}
                notice={added === undefined ? undefined : <RescanNote product={added} />}
              />
            );
          })}
        </>
      )}
    </div>
  );
}
