import type { Metadata } from 'next';
import { CompetitorTable } from '@/components/data/competitor-table.tsx';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { loadCompetitors } from '@/data/competitors.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { AddCompetitor } from '../settings/add-competitor.tsx';

export const metadata: Metadata = { title: 'Competitors — BetPromoAI' };
export const dynamic = 'force-dynamic';

export default async function CompetitorsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const client = await dbPool().connect();
  let data;
  try {
    const workspace = await loadWorkspace(client);
    data =
      workspace === undefined
        ? undefined
        : { workspace, competitors: await loadCompetitors(client, workspace, new Date()) };
  } finally {
    client.release();
  }
  return (
    <div className="grid gap-6">
      <header className="flex items-start justify-between gap-6">
        <div className="grid gap-1">
          <h1 className="text-xl font-bold tracking-tight">Competitors</h1>
          <p className="text-small text-tertiary">
            The competitors you monitor, and which of your verticals each one offers.
          </p>
        </div>
        {data === undefined ? null : (
          <AddCompetitor count={data.competitors.length} limit={data.workspace.competitorLimit} />
        )}
      </header>
      {data === undefined ? (
        <NoWorkspace />
      ) : (
        <CompetitorTable competitors={data.competitors} verticals={data.workspace.verticals} />
      )}
    </div>
  );
}
