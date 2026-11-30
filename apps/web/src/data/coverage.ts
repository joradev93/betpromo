/**
 * The comparison screen's input, read from the database. Only `active` records with a parsed
 * promotion take part (Review Focus 2): a `pending_removal` record was not seen in the last scan
 * and a list-only record has no fields to compare.
 */
import type { CompareResult, CompetitorParty } from '@betpromo/compare';
import { compare } from '@betpromo/compare';
import type { ClientBase } from 'pg';
import { loadCompetitorRecords, loadCompetitors } from './competitors.ts';
import { loadOwnPromotions, parseStoredPromotion } from './own.ts';
import type { Workspace } from './workspace.ts';

export async function loadComparison(
  client: ClientBase,
  workspace: Workspace,
  now: Date,
): Promise<CompareResult> {
  const own = await loadOwnPromotions(client);
  const competitors: CompetitorParty[] = [];
  for (const competitor of await loadCompetitors(client, workspace, now)) {
    const records = await loadCompetitorRecords(client, competitor.id, workspace.verticals);
    competitors.push({
      id: competitor.id,
      label: competitor.domain,
      promotions: records.flatMap((r) =>
        r.status === 'active' && r.promotion !== undefined
          ? [parseStoredPromotion(r.promotion)]
          : [],
      ),
      presence: competitor.presence,
    });
  }
  return compare({
    verticals: workspace.verticals,
    own: own.map((p) => p.promotion),
    competitors,
  });
}
