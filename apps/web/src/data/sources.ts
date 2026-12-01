/**
 * The sources screen's data (S10d spec §5.5, S10f spec §8), server-only: every source with whether
 * it was read and, for a competitor, what its latest scan run counted per vertical; for an own
 * source, how many promotions are stored from it (`own_promotions` by `source_ref`).
 * Relative imports only in this folder: scripts load it.
 */
import type { VerticalCounts } from '@betpromo/compare';
import type { ClientBase } from 'pg';
import { loadCapture } from './capture.ts';

export interface SourceRow {
  readonly name: string;
  readonly kind: 'website' | 'document' | 'competitor';
  /**
   * `read`: a competitor with a `scan_runs` row, a document with `read_at`, the website once a
   * manual scan applied a reading of it (a `scan_applied` step).
   */
  readonly status: 'read' | 'waiting';
  /** `report.verticals` of the competitor's latest scan run; absent when the run has none. */
  readonly counts?: VerticalCounts;
  /** An own source once read: the promotions stored from it. Absent before. */
  readonly promotions?: number;
}

interface OwnRead {
  id: string;
  read: boolean;
  promotions: number;
}

/** Own sources in the order they were added, then the competitors by domain (as `loadCapture`). */
export async function loadSources(client: ClientBase): Promise<SourceRow[]> {
  const capture = await loadCapture(client);
  const own = await client.query<OwnRead>(
    `SELECT s.id,
            CASE s.kind
              WHEN 'document' THEN s.read_at IS NOT NULL
              ELSE EXISTS (SELECT 1 FROM manual_scan_steps m
                            WHERE m.item_key = 'own-website' AND m.kind = 'scan_applied')
            END AS read,
            (SELECT count(*)::int FROM own_promotions p
              WHERE p.source = s.kind AND p.source_ref = s.id) AS promotions
       FROM own_sources s`,
  );
  const ownOf = new Map(own.rows.map((r) => [r.id, r]));
  const rows: SourceRow[] = capture.sources.map(({ id, name, kind }) => {
    const known = ownOf.get(id);
    return known?.read === true
      ? { name, kind, status: 'read', promotions: known.promotions }
      : { name, kind, status: 'waiting' };
  });
  const ids = capture.competitors.filter((c) => c.scan !== undefined).map((c) => c.id);
  const latest = await client.query<{ competitor_id: string; verticals: VerticalCounts | null }>(
    `SELECT DISTINCT ON (competitor_id) competitor_id, report -> 'verticals' AS verticals
       FROM scan_runs
      WHERE competitor_id = ANY($1::text[])
      ORDER BY competitor_id, finished_at DESC, id DESC`,
    [ids],
  );
  const countsOf = new Map(latest.rows.map((r) => [r.competitor_id, r.verticals]));
  for (const competitor of capture.competitors) {
    const counts = countsOf.get(competitor.id);
    rows.push({
      name: competitor.domain,
      kind: 'competitor',
      status: competitor.scan === undefined ? 'waiting' : 'read',
      ...(counts === null || counts === undefined ? {} : { counts }),
    });
  }
  return rows;
}
