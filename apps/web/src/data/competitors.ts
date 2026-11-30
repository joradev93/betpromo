/**
 * The monitored competitors (`scan_targets`) with what their scans say: presence per vertical from
 * the latest complete scan, status from the latest scan of any kind, and the complete-scan count
 * that decides history. `scan_targets.domain` is the competitor's display name.
 */
import type { Presence, VerticalCounts } from '@betpromo/compare';
import type { PromotionRecord, Vertical } from '@betpromo/domain';
import { loadState } from '@betpromo/identity';
import type { ClientBase } from 'pg';
import { competitorStatus, presenceOf } from './rules.ts';
import type { Workspace } from './workspace.ts';
import { loadWorkspace } from './workspace.ts';

export interface CompetitorSummary {
  readonly id: string;
  readonly domain: string;
  readonly presence: Readonly<Partial<Record<Vertical, Presence>>>;
  readonly status: 'active' | 'stale' | 'not_scanned';
  readonly lastScanAt?: string;
  readonly completeScans: number;
}

interface TargetRow {
  competitor_id: string;
  domain: string;
  active_verticals: Vertical[];
  latest_finished_at: Date | null;
  latest_complete: boolean | null;
  /** `report.verticals` of the latest complete scan; NULL before one, or on rows older than S10b. */
  complete_verticals: VerticalCounts | null;
  complete_scans: number;
}

/** Enabled targets ordered by domain, at most `competitorLimit`, with their scan facts. */
export async function loadCompetitors(
  client: ClientBase,
  workspace: Workspace,
  now: Date,
): Promise<CompetitorSummary[]> {
  const { rows } = await client.query<TargetRow>(
    `SELECT t.competitor_id, t.domain, t.active_verticals,
            latest.finished_at AS latest_finished_at,
            latest.complete AS latest_complete,
            done.report -> 'verticals' AS complete_verticals,
            (SELECT count(*) FROM scan_runs s
              WHERE s.competitor_id = t.competitor_id AND s.complete)::int AS complete_scans
       FROM scan_targets t
       LEFT JOIN LATERAL (
         SELECT finished_at, complete FROM scan_runs s
          WHERE s.competitor_id = t.competitor_id
          ORDER BY finished_at DESC, id DESC LIMIT 1
       ) latest ON true
       LEFT JOIN LATERAL (
         SELECT report FROM scan_runs s
          WHERE s.competitor_id = t.competitor_id AND s.complete
          ORDER BY finished_at DESC, id DESC LIMIT 1
       ) done ON true
      WHERE t.enabled
      ORDER BY t.domain COLLATE "C", t.competitor_id COLLATE "C"
      LIMIT $1`,
    [workspace.competitorLimit],
  );
  return rows.map((row) => toSummary(row, workspace.verticals, now));
}

function toSummary(row: TargetRow, verticals: readonly Vertical[], now: Date): CompetitorSummary {
  const latest =
    row.latest_finished_at === null || row.latest_complete === null
      ? undefined
      : { finished_at: row.latest_finished_at.toISOString(), complete: row.latest_complete };
  const counts = row.complete_verticals ?? undefined;
  const presence: Partial<Record<Vertical, Presence>> = {};
  for (const vertical of verticals) {
    presence[vertical] = presenceOf(counts, vertical, row.active_verticals);
  }
  return {
    id: row.competitor_id,
    domain: row.domain,
    presence,
    status: competitorStatus(latest, now),
    ...(latest === undefined ? {} : { lastScanAt: latest.finished_at }),
    completeScans: row.complete_scans,
  };
}

/**
 * A record the screens read for these verticals (CLAUDE.md rule 8): one with a component in one of
 * them or in `multi`. A list-only record has no parsed promotion, so its vertical is unknown: it
 * stays, never dropped.
 */
function inVerticals(record: PromotionRecord, verticals: readonly Vertical[]): boolean {
  if (record.promotion === undefined) return true;
  return record.promotion.components.some(
    (c) => c.vertical === 'multi' || verticals.includes(c.vertical),
  );
}

/**
 * The identity records of one competitor in the given verticals (`inVerticals`),
 * `pending_removal` and list-only ones included.
 */
export async function loadCompetitorRecords(
  client: ClientBase,
  competitorId: string,
  verticals: readonly Vertical[],
): Promise<PromotionRecord[]> {
  const state = await loadState(client, competitorId);
  return state.promotions.filter((record) => inVerticals(record, verticals));
}

/**
 * One listed competitor by domain, compared lower-cased. Undefined with no workspace, for an
 * unknown or disabled domain, and for one beyond the competitor limit (it is not on the dashboard
 * either). `now` decides the status, as in loadCompetitors.
 */
export async function findCompetitorByDomain(
  client: ClientBase,
  domain: string,
  now: Date,
): Promise<CompetitorSummary | undefined> {
  const workspace = await loadWorkspace(client);
  if (workspace === undefined) return undefined;
  const wanted = domain.toLowerCase();
  const competitors = await loadCompetitors(client, workspace, now);
  return competitors.find((c) => c.domain.toLowerCase() === wanted);
}

/**
 * Records with `status = 'active'` across the given competitors, in the given verticals as
 * `inVerticals` reads them (list-only records stay): the Tracked KPI.
 */
export async function countTracked(
  client: ClientBase,
  competitorIds: readonly string[],
  verticals: readonly Vertical[],
): Promise<number> {
  const { rows } = await client.query<{ tracked: number }>(
    `SELECT count(*)::int AS tracked FROM competitor_promotions p
      WHERE p.status = 'active' AND p.competitor_id = ANY($1::text[])
        AND (p.promotion IS NULL
             OR EXISTS (SELECT 1 FROM jsonb_array_elements(p.promotion -> 'components') c
                         WHERE c ->> 'vertical' = 'multi' OR c ->> 'vertical' = ANY($2::text[])))`,
    [competitorIds, verticals],
  );
  const tracked = rows[0]?.tracked;
  if (tracked === undefined) throw new Error('count returned no row');
  return tracked;
}
