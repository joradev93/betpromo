import type { Vertical } from '@betpromo/domain';
import type { Metadata } from 'next';
import { ChevronLeftIcon } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { GapBadge } from '@/components/ui/gap-badge.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { loadGeneratedPromotion, recheckStaleForScreens } from '@/data/generation-store.ts';
import { shownCompliance } from '@/data/generated-compliance.ts';
import { loadLineChat } from '@/data/line-chat-store.ts';
import { loadLineDrafts } from '@/data/line-drafts.ts';
import type { LineView } from '@/data/line-view.ts';
import { gameWarning, loadLineView, parseLineKey } from '@/data/line-view.ts';
import { GamesWarning } from '@/components/promotion/line-reason.tsx';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import type { LineDraftScreen } from './actions.ts';
import { BACK, COMPETITORS_CHANGED, NOT_ON_COMPARE, TAB_YOU } from './copy.ts';
import { DRAFT_TAB, partyCount, pickTab } from './line-tabs.ts';
import { LineWorkspace } from './line-workspace.tsx';
import { PartyTab } from './promotion-tab.tsx';

export const metadata: Metadata = { title: 'Comparison line — BetPromoAI' };
export const dynamic = 'force-dynamic';

/** One line per party: what each has on the line, never a zero for a competitor not seen there. */
function summary(view: LineView, vertical: Exclude<Vertical, 'multi'>): string {
  const you = view.you.promotions.length;
  const parts = [`You: ${you === 0 ? 'not offered' : partyCount(view.you, vertical)}`];
  for (const c of view.competitors) parts.push(`${c.label}: ${partyCount(c, vertical)}`);
  return parts.join(' · ');
}

/**
 * One comparison line (S10h, spec `2026-12-02-line-page-design.md`): every promotion on it by
 * party, with why each sits there, the line's draft and the line's chat. Stale draft results are
 * checked again first (mechanical rules, no model call), as on /compare.
 */
export default async function LinePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{
    readonly vertical: string;
    readonly row: string;
    readonly form: string;
  }>;
  readonly searchParams: Promise<{ readonly delay?: string; readonly tab?: string }>;
}) {
  await awaitDelay(searchParams);
  const { tab } = await searchParams;
  const client = await dbPool().connect();
  let data;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace === undefined) return <NoWorkspace />;
    const key = parseLineKey(await params, workspace.verticals);
    if (key === undefined) notFound();
    const now = new Date();
    const ruleset = await recheckStaleForScreens(client, now);
    const view = await loadLineView(client, workspace, key, now, {
      drafts: (c, w) => loadLineDrafts(c, w, { ruleset }),
    });
    if (view === undefined) notFound();
    let draft: LineDraftScreen | undefined;
    if (view.draft !== undefined) {
      const stored = await loadGeneratedPromotion(client, view.draft.id, { ruleset });
      if (stored !== undefined) {
        draft = {
          id: stored.id,
          origin: stored.origin,
          promotion: stored.promotion,
          reasons: stored.reasons,
          report: shownCompliance(stored.compliance),
        };
      }
    }
    data = {
      view,
      draft,
      messages: await loadLineChat(client, key),
      jurisdictions: workspace.jurisdictions,
    };
  } finally {
    client.release();
  }

  const { view } = data;
  // parseLineKey never gives `multi`.
  const vertical = view.key.vertical as Exclude<Vertical, 'multi'>;
  const parties = [view.you, ...view.competitors].map((p) => ({
    id: p.id,
    label: p.id === 'you' ? TAB_YOU : p.label,
    count: partyCount(p, vertical),
    content: <PartyTab party={p} vertical={vertical} />,
  }));
  const ids = [...parties.map((p) => p.id), DRAFT_TAB];

  const games = gameWarning([view.you, ...view.competitors]);
  const header = (
    <header className="grid gap-2">
      <Link
        href="/compare"
        className="inline-flex w-fit items-center gap-1 text-small text-accent-text hover:underline"
      >
        <ChevronLeftIcon aria-hidden="true" className="size-3.5" />
        {BACK}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold tracking-tight">{view.label}</h1>
        <VerticalBadge vertical={view.key.vertical} />
        {view.gap ? <GapBadge>gap</GapBadge> : null}
      </div>
      <p className="text-small text-secondary">{summary(view, vertical)}</p>
      {view.onCompare ? null : (
        <p data-testid="not-on-compare" className="text-small text-tertiary">
          {NOT_ON_COMPARE}
        </p>
      )}
      {games === undefined ? null : <GamesWarning warning={games} />}
      {view.competitorsChangedAfterDraft ? (
        <p
          data-testid="competitors-changed"
          className="w-fit rounded-md bg-surface px-3 py-2 text-small text-warning shadow-card"
        >
          {COMPETITORS_CHANGED}
        </p>
      ) : null}
    </header>
  );

  return (
    <LineWorkspace
      lineKey={view.key}
      header={header}
      gap={view.gap}
      parties={parties}
      initialTab={pickTab(tab, ids, view.gap)}
      initialDraft={data.draft}
      initialMessages={data.messages}
      jurisdictions={data.jurisdictions}
      compareColumns={[view.you, ...view.competitors].flatMap((p) =>
        p.promotions.map((lp) => ({
          id: lp.id,
          kind: p.id === 'you' ? ('you' as const) : ('competitor' as const),
          party: p.id === 'you' ? TAB_YOU : p.label,
          promotion: lp.promotion,
          onLine: lp.onLine,
        })),
      )}
    />
  );
}
