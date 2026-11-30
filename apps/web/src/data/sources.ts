/**
 * The sources screen's data (S10d spec §5.5), server-only: every source of the first scan with
 * whether it was read and, for a competitor, what its latest scan run counted per vertical.
 * Relative imports only in this folder: scripts load it.
 */
import type { VerticalCounts } from '@betpromo/compare';
import type { ClientBase } from 'pg';
import { loadCapture } from './capture.ts';

export interface SourceRow {
  readonly name: string;
  readonly kind: 'website' | 'document' | 'competitor';
  /** `read` only for a competitor with a `scan_runs` row; own sources are never parsed in S10d. */
  readonly status: 'read' | 'waiting';
  /** `report.verticals` of the competitor's latest scan run; absent when the run has none. */
  readonly counts?: VerticalCounts;
}

/** Own sources in the order they were added, then the competitors by domain (as `loadCapture`). */
export async function loadSources(client: ClientBase): Promise<SourceRow[]> {
  const capture = await loadCapture(client);
  const rows: SourceRow[] = capture.sources.map(({ name, kind }) => ({
    name,
    kind,
    status: 'waiting',
  }));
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
