import type { CompareResult } from '@betpromo/compare';
import type { Product } from '@betpromo/domain';
import type { Metadata } from 'next';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import type { ComparePromotions } from '@/data/compare-view.ts';
import { loadCompareView } from '@/data/compare-view.ts';
import type { LineDrafts } from '@/data/line-drafts.ts';
import { loadScreenLineDrafts } from '@/data/line-drafts.ts';
import { loadRescanNotice } from '@/data/settings.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { generateLineAction } from './actions.ts';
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
  let data:
    | {
        result: CompareResult;
        promotions: ComparePromotions;
        parties: Party[];
        waiting: readonly Product[];
        drafts: LineDrafts;
        jurisdictions: readonly string[];
      }
    | undefined;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace !== undefined) {
      const now = new Date();
      // One pg client runs one query at a time: concurrent queries on it are deprecated in pg.
      const { result, promotions, competitors } = await loadCompareView(client, workspace, now);
      const notice = await loadRescanNotice(client);
      // Drafts' results go stale when the rules change: checked again first, as on /generate. A
      // failed re-check never fails the comparison; stale results then show as not checked yet.
      const drafts = await loadScreenLineDrafts(client, workspace, now);
      data = {
        result,
        promotions,
        parties: competitors.map((c) => ({ id: c.id, label: c.domain })),
        // Products added in settings that competitors have not been read for (spec stage 02).
        waiting: notice?.products ?? [],
        drafts,
        jurisdictions: workspace.jurisdictions,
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
                promotions={data.promotions}
                drafts={data.drafts[t.vertical] ?? {}}
                jurisdictions={data.jurisdictions}
                generateDraft={generateLineAction}
                notice={added === undefined ? undefined : <RescanNote product={added} />}
              />
            );
          })}
        </>
      )}
    </div>
  );
}
