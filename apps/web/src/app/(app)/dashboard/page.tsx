import { rulesetVersion } from '@betpromo/compliance';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ClientBase } from 'pg';
import { CompetitorTable } from '@/components/data/competitor-table.tsx';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { changedPromotions, loadActivity } from '@/data/changes.ts';
import { countTracked, loadCompetitors, promotionScope } from '@/data/competitors.ts';
import { countUnlearnedCompetitors } from '@/data/capture.ts';
import { loadCompliance } from '@/data/compliance.ts';
import { loadComparison } from '@/data/coverage.ts';
import { loadOwnPromotions } from '@/data/own.ts';
import { changesKpi, hasHistory } from '@/data/rules.ts';
import { currentRuleset } from '@/data/ruleset.ts';
import type { Workspace } from '@/data/workspace.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { FINISH_SETUP, unlearnedLine } from '../scan/copy.ts';
import { groupActivity } from './activity-groups.ts';
import { ActivityPanel } from './activity-panel.tsx';
import { KpiStrip } from './kpi-strip.tsx';
import { dashboardSubtitle, limitUsage } from './subtitle.ts';

export const metadata: Metadata = { title: 'Dashboard — BetPromoAI' };
export const dynamic = 'force-dynamic';

async function loadDashboard(client: ClientBase, workspace: Workspace, now: Date) {
  const competitors = await loadCompetitors(client, workspace, now);
  const ids = competitors.map((c) => c.id);
  const withHistory = competitors.filter((c) => hasHistory(c.completeScans)).map((c) => c.id);

  const own = await loadOwnPromotions(client);
  const comparison = await loadComparison(client, workspace, now);
  const { flags, notAssessed } = await loadCompliance(
    client,
    workspace,
    rulesetVersion(await currentRuleset(client)),
  );
  // Changes of promotions outside the operator's products stay off the dashboard (rule 8).
  const scope = await promotionScope(client, ids, workspace.verticals);
  const perCompetitor = [];
  const trackedBy = [];
  for (const c of competitors) {
    perCompetitor.push({
      hasHistory: hasHistory(c.completeScans),
      changed: await changedPromotions(client, c.id, now, scope.outside),
    });
    // A competitor never scanned has no count: a dash, never a zero (CLAUDE.md rule 6).
    trackedBy.push({
      domain: c.domain,
      count:
        c.status === 'not_scanned'
          ? undefined
          : await countTracked(client, [c.id], workspace.verticals, scope.outside),
    });
  }
  return {
    competitors,
    kpis: {
      ownPromotions: own.length,
      tracked: await countTracked(client, ids, workspace.verticals, scope.outside),
      trackedBy,
      // No own promotions: nothing to have a gap against (spec stage 09), an empty state.
      gaps:
        comparison.status === 'nothing_to_compare'
          ? undefined
          : comparison.tables.reduce((sum, t) => sum + t.gaps.length, 0),
      ownUnplaced: comparison.ownUnplaced,
      flags,
      notAssessed,
      hasJurisdictions: workspace.jurisdictions.length > 0,
      changes: changesKpi(perCompetitor),
    },
    hasHistory: withHistory.length > 0,
    unlearned: await countUnlearnedCompetitors(
      client,
      workspace.competitorLimit,
      workspace.verticals,
    ),
    // Only the competitors with history: the panel follows the history rule.
    activity: groupActivity(
      withHistory.length === 0 ? [] : await loadActivity(client, withHistory, now, scope.outside),
      { verticals: workspace.verticals, now, listOnly: scope.listOnly },
    ),
  };
}

export default async function DashboardPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const now = new Date();
  const client = await dbPool().connect();
  let data;
  try {
    const workspace = await loadWorkspace(client);
    data =
      workspace === undefined
        ? undefined
        : { workspace, ...(await loadDashboard(client, workspace, now)) };
  } finally {
    client.release();
  }
  if (data === undefined) {
    return (
      <div className="grid gap-6">
        <h1 className="text-xl font-bold tracking-tight">Dashboard</h1>
        <NoWorkspace />
      </div>
    );
  }
  const listed = data.competitors.length;
  return (
    <div className="grid gap-6">
      <header className="flex items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-small text-tertiary">
            {dashboardSubtitle(data.workspace.products, listed)}
          </p>
        </div>
        <p className="text-small text-tertiary">
          {limitUsage(listed, data.workspace.competitorLimit)}
        </p>
      </header>
      {data.unlearned === 0 ? null : (
        <div
          data-testid="finish-setup"
          className="flex items-center justify-between gap-4 rounded-md bg-surface shadow-card px-4 py-3"
        >
          <p className="text-small text-secondary">{unlearnedLine(data.unlearned)}</p>
          <Link href="/scan" className="rounded-sm text-small text-accent-text hover:underline">
            {FINISH_SETUP}
          </Link>
        </div>
      )}
      <KpiStrip {...data.kpis} />
      <CompetitorTable
        competitors={data.competitors}
        verticals={data.workspace.verticals}
        now={now}
      />
      <ActivityPanel hasHistory={data.hasHistory} groups={data.activity} />
    </div>
  );
}
