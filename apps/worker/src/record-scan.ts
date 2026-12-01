/**
 * The one writer of a scan's record (S10b): the `scan_runs` row, whose report carries the diff
 * count and the per-vertical counts, and the scan's `promotion_changes` rows, provisional matches
 * marked. A competitor's first scan is its baseline and writes no change (D2). The night run and the
 * manual run (scan-store.ts) call this inside the transaction that stores the new state; a manual
 * run's scans carry its `manual_scan_id`. The e2e seed calls it too, so the data
 * screens are tested against the rows the worker writes. Relative imports only: e2e/s10b/seed.ts
 * loads this file by path.
 */
import type { Vertical } from '@betpromo/domain';
import type { CompetitorState, Scan, ScanResult } from '@betpromo/identity';
import { scanObservations } from '@betpromo/identity';
import type { ClientBase } from 'pg';
import { changeRows, isBaseline, verticalCounts } from './change-log.ts';

export interface ScanRecord<R extends { readonly complete: boolean }> {
  readonly competitorId: string;
  /** The night the scan belongs to, YYYY-MM-DD. */
  readonly night: string;
  readonly startedAt: string;
  /** Also the time each change is recorded at. */
  readonly finishedAt: string;
  /** The scan's own report (`ScanReport` in the worker); stored with the counts added. */
  readonly report: R;
  /** The target's active verticals: the ones counted in the report. */
  readonly verticals: readonly Vertical[];
  /** The competitor's state before the scan. */
  readonly before: CompetitorState;
  readonly scan: Scan;
  readonly result: ScanResult;
  /** The manual run (`manual_scans.id`) that made this scan; absent for a night scan (NULL). */
  readonly manualScanId?: number;
}

/** Writes the scan's run record and change log; returns the `scan_runs` id. */
export async function recordScan<R extends { readonly complete: boolean }>(
  client: ClientBase,
  record: ScanRecord<R>,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO scan_runs
       (competitor_id, night, started_at, finished_at, complete, report, manual_scan_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      record.competitorId,
      record.night,
      record.startedAt,
      record.finishedAt,
      record.report.complete,
      JSON.stringify({
        ...record.report,
        diffs: record.result.diffs.length,
        verticals: verticalCounts(scanObservations(record.before, record.scan), record.verticals),
      }),
      record.manualScanId ?? null,
    ],
  );
  const scanRunId = rows[0]?.id;
  if (scanRunId === undefined) throw new Error('scan_runs insert returned no id');
  if (isBaseline(record.before)) return scanRunId;
  for (const row of changeRows(record.result)) {
    await client.query(
      `INSERT INTO promotion_changes
         (competitor_id, scan_run_id, night, promotion_id, name, diff, provisional, recorded_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        record.competitorId,
        scanRunId,
        record.night,
        row.promotion_id,
        row.name,
        JSON.stringify(row.diff),
        row.provisional === undefined ? null : JSON.stringify(row.provisional),
        record.finishedAt,
      ],
    );
  }
  return scanRunId;
}
