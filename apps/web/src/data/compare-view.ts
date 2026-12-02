/**
 * The comparison with the promotions behind its marks (backlog item 10): the one builder of the
 * comparison (`loadComparison`, the dashboard's, returns its `result`), given every promotion's id,
 * and for each covered cell the promotions the shared drawer opens, each with the page a scan
 * read it from (item 11). Only `active` records with a parsed promotion take part (Review Focus
 * 2): a `pending_removal` record was not seen in the last scan and a list-only record has no fields
 * to compare. Server-only. Relative imports only in this folder.
 */
import type { CompareResult, CompetitorParty } from '@betpromo/compare';
import { compare } from '@betpromo/compare';
import { loadState } from '@betpromo/identity';
import type { ClientBase } from 'pg';
import type { CompetitorSummary } from './competitors.ts';
import { loadCompetitorDetail, loadCompetitors } from './competitors.ts';
import { loadOwnPromotions, parseStoredPromotion } from './own.ts';
import type { DrawerPromotion } from './promotion-source.ts';
import { sourceUrlOf } from './promotion-source.ts';
import type { Workspace } from './workspace.ts';

/** The identity state the website reading keeps (apps/worker/src/manual/own-website.ts). */
export const OWN_WEBSITE_ID = 'own-website';
const YOU = 'you';

/** Party (`'you'` or a competitor id) → promotion id → what the drawer shows. */
export type ComparePromotions = Readonly<Record<string, Readonly<Record<string, DrawerPromotion>>>>;

export interface CompareView {
  readonly result: CompareResult;
  /** Only the promotions some line names (`Line.promotionIds`) or that no line could take (`unplacedIds`). */
  readonly promotions: ComparePromotions;
  /** The competitors compared, as `loadCompetitors` gives them. */
  readonly competitors: readonly CompetitorSummary[];
}

/**
 * The operator's own promotions as the drawer shows them. A website promotion links the page the
 * website reading read it from (`sourceUrlOf` on that reading's identity state; its row id is the
 * record id). The address the operator typed is not such a page, and a document has none: no link.
 */
async function ownDrawerPromotions(client: ClientBase): Promise<DrawerPromotion[]> {
  const own = await loadOwnPromotions(client);
  const state = await loadState(client, OWN_WEBSITE_ID);
  return own.map((p) => {
    const record = p.source === 'website' ? state.promotions.find((r) => r.id === p.id) : undefined;
    const sourceUrl = record === undefined ? undefined : sourceUrlOf(record, state.pages);
    return {
      id: p.id,
      name: p.promotion.name,
      promotion: p.promotion,
      ...(sourceUrl === undefined ? {} : { sourceUrl }),
    };
  });
}

export async function loadCompareView(
  client: ClientBase,
  workspace: Workspace,
  now: Date,
): Promise<CompareView> {
  const own = await ownDrawerPromotions(client);
  const byParty = new Map<string, readonly DrawerPromotion[]>([[YOU, own]]);
  const competitors: CompetitorParty[] = [];
  const summaries = await loadCompetitors(client, workspace, now);
  // One pg client runs one query at a time: one competitor after another.
  for (const competitor of summaries) {
    const detail = await loadCompetitorDetail(client, competitor.id, workspace.verticals);
    const compared: DrawerPromotion[] = detail.records.flatMap((r) => {
      if (r.status !== 'active' || r.promotion === undefined) return [];
      const sourceUrl = detail.sources[r.id];
      return [
        {
          id: r.id,
          name: r.name,
          promotion: parseStoredPromotion(r.promotion),
          status: r.status,
          ...(sourceUrl === undefined ? {} : { sourceUrl }),
        },
      ];
    });
    byParty.set(competitor.id, compared);
    competitors.push({
      id: competitor.id,
      label: competitor.domain,
      promotions: compared.map((p) => p.promotion),
      promotionIds: compared.map((p) => p.id),
      presence: competitor.presence,
    });
  }
  const result = compare({
    verticals: workspace.verticals,
    own: own.map((p) => p.promotion),
    ownIds: own.map((p) => p.id),
    competitors,
  });

  const named = new Map<string, Set<string>>();
  for (const table of result.tables) {
    // Promotions no line names, so /compare can say which ones they are.
    for (const [party, ids] of Object.entries(table.unplacedIds)) {
      const set = named.get(party) ?? new Set<string>();
      for (const id of ids) set.add(id);
      named.set(party, set);
    }
    for (const line of table.lines) {
      for (const [party, ids] of Object.entries(line.promotionIds)) {
        const set = named.get(party) ?? new Set<string>();
        for (const id of ids) set.add(id);
        named.set(party, set);
      }
    }
  }
  const promotions: Record<string, Record<string, DrawerPromotion>> = {};
  for (const [party, ids] of named) {
    const all = byParty.get(party) ?? [];
    promotions[party] = Object.fromEntries(all.filter((p) => ids.has(p.id)).map((p) => [p.id, p]));
  }
  return { result, promotions, competitors: summaries };
}
