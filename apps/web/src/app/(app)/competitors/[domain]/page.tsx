import { verticalLabel } from '@betpromo/alert/format';
import type { Vertical } from '@betpromo/domain';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { relativeTime } from '@/components/data/competitor-table.tsx';
import { findCompetitorByDomain, loadCompetitorDetail } from '@/data/competitors.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { PromotionTable } from './promotion-table.tsx';

export const metadata: Metadata = { title: 'Competitor — BetPromoAI' };
export const dynamic = 'force-dynamic';

export default async function CompetitorDetailPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly domain: string }>;
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const { domain } = await params;
  const now = new Date();
  const client = await dbPool().connect();
  let data;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace === undefined) return <NoWorkspace />;
    const competitor = await findCompetitorByDomain(client, decodeURIComponent(domain), now);
    if (competitor === undefined) notFound();
    data = {
      competitor,
      ...(await loadCompetitorDetail(client, competitor.id, workspace.verticals)),
    };
  } finally {
    client.release();
  }
  const { competitor, records, listOnly, sources } = data;
  const verticals = new Set<Vertical>();
  for (const record of records) {
    for (const v of record.promotion?.verticals ?? []) verticals.add(v);
  }
  const count = `${String(records.length)} ${records.length === 1 ? 'promotion' : 'promotions'}`;
  const scanned =
    competitor.lastScanAt === undefined
      ? 'not scanned yet'
      : `scanned ${relativeTime(competitor.lastScanAt, now)}`;
  const subtitle = [
    count,
    ...(verticals.size === 0 ? [] : [[...verticals].map(verticalLabel).join(' + ')]),
    scanned,
  ].join(' · ');
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl font-bold tracking-tight">{competitor.domain}</h1>
        <p className="text-small text-tertiary">{subtitle}</p>
      </header>
      <PromotionTable records={records} listOnly={listOnly} sources={sources} />
    </div>
  );
}
